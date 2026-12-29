import { calculate, references } from "./formula";
import { isRead, WorkError, type Field, type Fixes, type Kind, type Readings, type Recipe, type Values } from "./types";

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const flat = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\s\u00a0]+/g, " ").trim();

/** One spelling for each value, so 1,200.00 and £1200 are the same number. Null when it isn't that kind of value. */
export function clean(kind: Kind, raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (kind === "number" || kind === "formula") {
    const number = text.replace(/[\s,£$€%]/g, "");
    return /^-?(\d+(\.\d+)?|\.\d+)$/.test(number) ? String(Number(number)) : null;
  }
  if (kind === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const date = new Date(`${text}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : null;
  }
  return text;
}

/** Whether a quote is really in the source and really holds the value. A reading that fails is never used. */
export function supported(kind: Kind, value: string, quote: string, source: string, guide = "") {
  const words = flat(quote);
  if (!words || !flat(source).includes(words)) return false;
  if (kind === "number") {
    const digits = value.replace(/\D/g, "").replace(/^0+|0+$/g, "");
    return words.replace(/\D/g, "").includes(digits);
  }
  if (kind === "date") {
    const [year, month, day] = value.split("-");
    return words.includes(String(Number(day))) && (words.includes(MONTHS[Number(month) - 1]) || words.includes(String(Number(month))) || words.includes(year));
  }
  // A rule may name the word to use, such as a department for a kind of job.
  return words.includes(flat(value)) || flat(value).includes(words) || flat(guide).includes(flat(value));
}

/** Works out an adjustment such as 4 + 1. Every number in it must come from the quote or the guide, so none is made up. */
export function adjust(value: string, sum: string, quote: string, guide: string): string | null {
  const numbers = (text: string) => (text.replace(/(\d),(?=\d{3})/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number);
  const known = new Set(numbers(`${quote} ${guide}`));
  const used = numbers(sum);
  if (/[{}]/.test(sum) || !used.includes(Number(value)) || !used.every((number) => known.has(number))) return null;
  try {
    const result = calculate(sum, () => null);
    return result === null ? null : String(result);
  } catch {
    return null;
  }
}

export function same(kind: Kind, a: string | undefined, b: string | undefined) {
  if (a === undefined || b === undefined) return a === b;
  return (clean(kind, a) ?? flat(a)) === (clean(kind, b) ?? flat(b)) || flat(a) === flat(b);
}

/** Long writing is never word for word the same, so it can't be matched by code. */
export const comparable = (field: Field, approved: string) => field.kind !== "written" || approved.length <= 80;

export function prepare(recipe: Recipe, readings: Readings, fixes: Fixes = {}): Values {
  const values: Values = {};
  const byLabel = new Map(recipe.fields.map((field) => [field.label, field]));
  for (const field of recipe.fields) {
    const fix = Object.hasOwn(fixes, field.key) ? fixes[field.key] : undefined;
    if (fix && "value" in fix) {
      values[field.key] = { value: fix.value, quote: "", source: null, by: "person" };
    } else if (isRead(field)) {
      // The trusted source first. Another one is better than nothing when it doesn't say.
      const order = fix ? [fix.source] : [field.source, ...recipe.sources.map((row) => row.key)];
      const source = order.find((key) => readings.found[key]?.[field.key]);
      const read = source && readings.found[source][field.key];
      if (read) values[field.key] = { ...read, source, by: "source" };
    } else if (field.kind === "written") {
      const written = readings.written[field.key];
      if (written) values[field.key] = { value: written, quote: "", source: null, by: "gemini" };
    } else {
      const result = calculate(field.formula, (label) => {
        const value = values[byLabel.get(label)?.key ?? ""]?.value;
        return value === undefined ? null : Number(value);
      });
      if (result !== null) values[field.key] = { value: String(result), quote: "", source: null, by: "formula" };
    }
  }
  return values;
}

/** Fields a person should look at: nothing found, or another source says something different. */
export function questions(recipe: Recipe, readings: Readings, fixes: Fixes = {}) {
  const values = prepare(recipe, readings, fixes);
  return recipe.fields.filter((field) => !values[field.key] || (isRead(field) && !Object.hasOwn(fixes, field.key) && others(recipe, readings, field, values[field.key]?.value).length > 0));
}

/** What the other sources say, when it differs. */
export function others(recipe: Recipe, readings: Readings, field: Field, value: string | undefined) {
  if (!isRead(field)) return [];
  return recipe.sources.flatMap((source) => {
    const read = readings.found[source.key]?.[field.key];
    return read && !same(field.kind, read.value, value) ? [{ source: source.key, name: source.name, ...read }] : [];
  });
}

const longDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** How a value reads on the page and in the finished work. */
export const show = (kind: Kind, value: string) => (kind === "date" && clean("date", value) ? longDate.format(new Date(value)) : value);

export function finish(recipe: Recipe, values: Values) {
  const byLabel = new Map(recipe.fields.map((field) => [field.label, field]));
  return recipe.output.replace(/\{([^{}]+)\}/g, (whole, label: string) => {
    const field = byLabel.get(label.trim());
    const value = field && values[field.key]?.value;
    return field ? (value === undefined ? `[${label.trim()} missing]` : show(field.kind, value)) : whole;
  });
}

/** Checks a recipe a person or Gemini wrote before it is used. */
export function check(recipe: Recipe) {
  const labels = new Set<string>();
  const keys = new Set<string>();
  const sources = new Set(recipe.sources.map((source) => source.key));
  if (!recipe.sources.length) throw new WorkError("Add at least one source.");
  if (sources.size !== recipe.sources.length) throw new WorkError("Each source needs its own name.");
  if (!recipe.fields.length) throw new WorkError("Add at least one field.");
  const numbers = new Set<string>();
  for (const field of recipe.fields) {
    if (/[{}]/.test(field.label)) throw new WorkError("Field names can't contain { or }.");
    if (labels.has(field.label) || keys.has(field.key)) throw new WorkError(`Two fields are called ${field.label}.`);
    if (isRead(field) && !sources.has(field.source)) throw new WorkError(`Choose a source for ${field.label}.`);
    if (field.kind === "formula") {
      for (const label of references(field.formula)) {
        if (!numbers.has(label)) throw new WorkError(`${field.label} uses {${label}}, which must be a number above it.`);
      }
      calculate(field.formula, () => 1);
    }
    if (field.kind === "number" || field.kind === "formula") numbers.add(field.label);
    labels.add(field.label);
    keys.add(field.key);
  }
  for (const label of references(recipe.output)) {
    if (!labels.has(label)) throw new WorkError(`The finished work uses {${label}}, which is not a field.`);
  }
  return recipe;
}
