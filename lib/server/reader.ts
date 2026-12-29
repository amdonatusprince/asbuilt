import "server-only";
import { z } from "zod";
import { adjust, clean, supported } from "@/lib/engine/work";
import { isRead, KINDS, type Field, type Readings, type Recipe } from "@/lib/engine/types";
import { listTools, readFromApp } from "./composio";
import { UserError } from "./errors";
import { ask, data, type Part } from "./gemini";

export const MAX_TEXT = 60_000;
export const MAX_FILE = 4_000_000;
const TEXT_FILE = /\.(txt|csv|md|eml|json|xml|html?)$/i;
const SCANS: Record<string, "image" | "document"> = { "application/pdf": "document", "image/png": "image", "image/jpeg": "image", "image/webp": "image" };

/** Every source becomes plain text, so each value can be checked against it. */
export async function readFile(file: File): Promise<string> {
  if (file.size > MAX_FILE) throw new UserError(`${file.name} is over 4 MB.`);
  let text: string;
  if (TEXT_FILE.test(file.name) || file.type.startsWith("text/")) text = await file.text();
  else if (SCANS[file.type]) {
    text = (await ask(z.object({ text: z.string() }), {
      system: "Copy all the text in this file exactly, in reading order. Keep each table row on one line. Don't summarize, correct or add anything.",
      parts: [{ type: SCANS[file.type], data: Buffer.from(await file.arrayBuffer()).toString("base64"), mime_type: file.type }],
    })).text;
  } else throw new UserError(`${file.name} can't be read. Save it as a PDF, image or text file.`);
  return tidy(text);
}
export function tidy(text: string) {
  const plain = text.replace(/[\p{Cf}\u0000-\u0008\u000b-\u001f]+/gu, " ").trim();
  if (plain.length > MAX_TEXT) throw new UserError("This source is too long. Use the part that matters.");
  return plain;
}

export type Evidence = { source: string; text: string };

const answer = z.object({
  found: z.array(z.object({ source: z.string(), field: z.string(), value: z.string(), quote: z.string(), calculation: z.string() })),
  written: z.array(z.object({ field: z.string(), text: z.string() })),
});

/** Reads the given fields from every source. Values that can't be checked against the source are dropped. */
export async function readFields(recipe: Recipe, evidence: Evidence[], fields: Field[] = recipe.fields): Promise<Readings> {
  const wanted = fields.filter((field) => field.kind !== "formula");
  const result: Readings = { found: {}, written: {} };
  if (!wanted.length) return result;
  const names = new Map(recipe.sources.map((source) => [source.key, source.name]));
  const given = evidence.filter((row) => row.text);
  const reply = await ask(answer, {
    system: [
      "You prepare work for an engineering consultancy from its own sources.",
      "For each field of kind text, number or date, look in every source separately and report what that source says. Leave out a source that doesn't say it. Never guess.",
      "Copy a short quote from the source, exactly as written, that contains the value.",
      "If the guide tells you to adjust a number for this job, keep value as the source says it and put the arithmetic in calculation, such as 4 + 1, using only numbers from the quote and the guide. Otherwise leave calculation empty.",
      "Write numbers with digits and a dot only, without units. Write dates as YYYY-MM-DD.",
      "For each field of kind written, decide or write it from the sources by following its guide. Use only facts in the sources, and answer with the text alone.",
    ].join(" "),
    parts: [{ type: "text", text: [
      data("fields", JSON.stringify(wanted.map(({ key, label, kind, guide }) => ({ field: key, name: label, kind, guide })))),
      ...given.map((row) => data(`source ${row.source}, ${names.get(row.source) ?? ""}`, row.text)),
    ].join("\n\n") }],
  });
  const byKey = new Map(wanted.map((field) => [field.key, field]));
  const texts = new Map(given.map((row) => [row.source, row.text]));
  for (const row of reply.found) {
    const field = byKey.get(row.field);
    const text = texts.get(row.source);
    if (!field || !isRead(field) || text === undefined) continue;
    const value = clean(field.kind, row.value);
    if (value === null || value.length > 2000 || !supported(field.kind, value, row.quote, text, field.guide)) continue;
    const sum = field.kind === "number" ? row.calculation.trim().slice(0, 200) : "";
    const adjusted = sum ? adjust(value, sum, row.quote, field.guide) : value;
    if (adjusted === null) continue;
    (result.found[row.source] ??= {})[field.key] = { value: adjusted, quote: row.quote.trim().slice(0, 500), ...(adjusted !== value && { sum }) };
  }
  for (const row of reply.written) {
    if (byKey.get(row.field)?.kind === "written" && row.text.trim()) result.written[row.field] = row.text.trim().slice(0, 20_000);
  }
  return result;
}

/** Turns one correction and its reason into better instructions for the field. Null when it only applies to that job. */
export async function improveGuide(field: Field, evidence: Evidence[], correction: { from: string; to: string; reason: string }) {
  const reply = await ask(z.object({ applies_to_future_work: z.boolean(), guide: z.string() }), {
    deep: true,
    system: [
      "An engineer corrected one value and gave a reason. Rewrite the field's guide so the same mistake isn't made on future jobs.",
      "Keep what still holds in the current guide. Describe where to look or how to decide, in one to three plain sentences.",
      "Never put this job's own values or names in the guide. Numbers and words that belong to the rule itself are fine. Write numbers as digits.",
      "Set applies_to_future_work to false when the reason is only about this one job, such as a phone call or a typing mistake.",
    ].join(" "),
    parts: [{ type: "text", text: [
      data("field", JSON.stringify({ name: field.label, kind: field.kind, guide: field.guide })),
      data("correction", JSON.stringify(correction)),
      ...evidence.map((row) => data(`source ${row.source}`, row.text.slice(0, 15_000))),
    ].join("\n\n") }],
  });
  const guide = reply.guide.trim().slice(0, 1000);
  return reply.applies_to_future_work && guide && guide !== field.guide ? guide : null;
}

const slug = (label: string, taken: Set<string>) => {
  const base = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "item";
  // A name such as "constructor" already means something in JavaScript.
  let key = base in {} ? `${base}_1` : base;
  for (let count = 2; taken.has(key); count += 1) key = `${base}_${count}`;
  taken.add(key);
  return key;
};
export function addKeys<T extends { key: string }>(rows: T[], label: (row: T) => string): T[] {
  const taken = new Set(rows.map((row) => row.key).filter(Boolean));
  return rows.map((row) => (row.key ? row : { ...row, key: slug(label(row), taken) }));
}

export const learned = z.object({
  sources: z.array(z.object({ name: z.string(), same_every_time: z.boolean(), text: z.string() })),
  fields: z.array(z.object({
    name: z.string(), kind: z.enum(KINDS), guide: z.string(), source: z.string().describe("Name of the source, or empty"), formula: z.string().describe("Only for kind formula, or empty"),
  })),
  output: z.string(),
  steps: z.array(z.string()),
});

export const RECIPE_RULES = [
  "Set same_every_time to true only for reference material the firm reuses on every job, such as a price list, and copy all its visible text into text, one row on each line. Otherwise leave text empty.",
  "fields: every value they looked up, decided or worked out, in the order it is needed. At most 20. Name them in general, never with this job's own values.",
  "Field kinds: text, number and date are copied from a source. formula is arithmetic on number fields above it, using their names in braces, such as {Hours} * {Rate}, with + - * / ( ) and min, max, round, up, down, and if({A} >= 10, value, other value). written is anything that needs judgement or writing, such as a priority or a reply.",
];

/** Watches a recording and writes the recipe the person followed. A person checks it before it is used. */
export async function learnRecipe(name: string, steps: { note: string; image: Buffer | null }[]): Promise<Recipe> {
  const parts: Part[] = steps.map((step) =>
    step.image ? { type: "image", data: step.image.toString("base64"), mime_type: "image/jpeg" } : { type: "text", text: data("note from the person", step.note) },
  );
  const reply = await ask(learned, {
    deep: true,
    system: [
      "You watch a person do one job on their computer and write a reusable recipe for doing the same kind of job again.",
      "You get screenshots and their notes, in order. The screens belong to the person's own software.",
      "steps: what the person did, in order, one short plain sentence each.",
      "sources: the kinds of document, message or record they read from, named in general, such as Client email. At most 6.",
      ...RECIPE_RULES,
      "guide: how to find or write the value, including any rule the person seemed to follow.",
      "output: the finished work as plain text, with {Field name} where each value goes and this job's values removed. Keep the line breaks a person would use. If there are several boxes to fill in, put each on its own line.",
      "Leave out passwords, personal chat and anything unrelated to the job.",
    ].join(" "),
    parts: [{ type: "text", text: data("name of the work", name) }, ...parts],
  });
  return toRecipe(reply);
}

/** Gives every part a key, and drops anything a recipe can't hold. */
export function toRecipe(reply: z.infer<typeof learned>): Recipe {
  const sources = addKeys([...new Map(reply.sources.map((row) => [row.name.trim().slice(0, 80), row])).entries()].filter(([source]) => source).slice(0, 6)
    .map(([source, row]) => ({ key: "", name: source, text: row.same_every_time ? row.text.trim().slice(0, MAX_TEXT) : "" })), (row) => row.name);
  if (!sources.length) sources.push({ key: "request", name: "Request", text: "" });
  const seen = new Set<string>();
  const fields = addKeys(reply.fields.flatMap((row) => {
    const label = row.name.replace(/[{}]/g, "").trim().slice(0, 80);
    if (!label || seen.has(label)) return [];
    seen.add(label);
    const read = isRead(row);
    return [{
      key: "", label, kind: row.kind, guide: row.guide.trim().slice(0, 1000), formula: row.kind === "formula" ? row.formula.trim().slice(0, 500) : "",
      source: read ? (sources.find((source) => source.name === row.source.trim()) ?? sources[0]).key : "",
    }];
  }).slice(0, 20), (row) => row.label);
  return { sources, fields, output: reply.output.trim().slice(0, 20_000), steps: reply.steps.map((row) => row.trim().slice(0, 300)).filter(Boolean).slice(0, 30) };
}

const MAX_READS = 3;

/** Finds a record in a connected app from a plain description. A search often gives only an ID, so it may read again to get the content. */
export async function findInApp(workspaceId: string, app: string, wanted: string) {
  const readable = (await listTools(app)).filter((tool) => tool.readOnly);
  if (!readable.length) throw new UserError("Asbuilt can't read from this app yet. Paste the text instead.");
  // Some apps have hundreds of tools, so the full details are given only for a few.
  const { tools: picked } = await ask(z.object({ tools: z.array(z.string()) }), {
    system: "Choose up to 8 tools that could find what the person describes and then read its full content. Search tools and tools that get one item are usually both needed.",
    parts: [{ type: "text", text: `${data("request", wanted)}\n\n${data("tools", readable.map((tool) => `${tool.slug}: ${tool.description.slice(0, 160)}`).join("\n"))}` }],
  });
  const tools = readable.filter((tool) => picked.slice(0, 8).includes(tool.slug));
  if (!tools.length) throw new UserError("Describe what you need in more detail.");
  const details = data("tools", tools.map((tool) => `${tool.slug}: ${tool.description.slice(0, 500)} ${tool.input.slice(0, 12_000)}`).join("\n"));

  let found = "";
  const seen: string[] = [];
  for (let reads = 0; reads < MAX_READS; reads += 1) {
    const next = await ask(z.object({ done: z.boolean(), tool: z.string(), arguments_json: z.string() }), {
      system: [
        "Get what the person describes from their app, one tool call at a time. Use only the listed tools and their own arguments. arguments_json is a JSON object. Ask for few results, with their full content.",
        "Set done to true once the last result holds the content itself, and not only a name, ID or link, or when no listed tool can get closer.",
      ].join(" "),
      parts: [{ type: "text", text: [data("request", wanted), details, ...seen].join("\n\n") }],
    });
    if (next.done && found) break;
    let input: unknown;
    try { input = JSON.parse(next.arguments_json || "{}"); } catch { input = null; }
    const parsed = z.record(z.string(), z.unknown()).safeParse(input);
    if (!parsed.success) break;
    try {
      const text = tidy(JSON.stringify(await readFromApp(workspaceId, app, next.tool, parsed.data), null, 1).slice(0, MAX_TEXT));
      if (text.length > 4) found = text;
      seen.push(data(`result of ${next.tool}`, text.slice(0, 20_000)));
    } catch (error) {
      if (!found && reads === MAX_READS - 1) throw error;
      if (!(error instanceof UserError)) throw error;
      seen.push(data(`result of ${next.tool}`, `Failed. ${error.message}`));
    }
  }
  if (!found) throw new UserError("The app has nothing like this. Describe it another way.");
  return found;
}
