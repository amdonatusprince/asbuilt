import { WorkError } from "./types";

const TOKEN = /\s*(\d+(?:\.\d+)?|\{[^{}]+\}|[a-z]+|[<>]=?|[-+*/(),=])/iy;
const FUNCTIONS: Record<string, (...values: number[]) => number> = {
  min: Math.min, max: Math.max, up: Math.ceil, down: Math.floor,
  round: (value, places = 0) => Math.round((value + Number.EPSILON) * 10 ** places) / 10 ** places,
};
const COMPARE: Record<string, (a: number, b: number) => boolean> = {
  "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b, "=": (a, b) => a === b,
};

export const references = (text: string) => [...text.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1].trim());

/** Arithmetic is done by code, never by a model. Returns null when a value it needs is missing. */
export function calculate(formula: string, lookup: (label: string) => number | null): number | null {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  const text = formula.trim();
  while (TOKEN.lastIndex < text.length) {
    const match = TOKEN.exec(text);
    if (!match) throw new WorkError(`Check the formula ${text}.`);
    tokens.push(match[1]);
  }
  let at = 0;
  let missing = false;
  const bad = () => new WorkError(`Check the formula ${text}.`);
  const take = (token: string) => (tokens[at] === token ? ((at += 1), true) : false);

  function part(): number {
    const token = tokens[at++];
    if (token === undefined) throw bad();
    if (token === "-") return -part();
    if (token === "(") {
      const value = sum();
      if (!take(")")) throw bad();
      return value;
    }
    if (token.startsWith("{")) {
      const value = lookup(token.slice(1, -1).trim());
      if (value === null) missing = true;
      return value ?? 1;
    }
    if (/^\d/.test(token)) return Number(token);
    if (token.toLowerCase() === "if" && take("(")) {
      const left = sum();
      const sign = tokens[at++] ?? "";
      if (!Object.hasOwn(COMPARE, sign)) throw bad();
      const holds = COMPARE[sign](left, sum());
      if (!take(",")) throw bad();
      const yes = sum();
      if (!take(",")) throw bad();
      const no = sum();
      if (!take(")")) throw bad();
      return holds ? yes : no;
    }
    const run = Object.hasOwn(FUNCTIONS, token.toLowerCase()) ? FUNCTIONS[token.toLowerCase()] : undefined;
    if (!run || !take("(")) throw bad();
    const values = [sum()];
    while (take(",")) values.push(sum());
    if (!take(")")) throw bad();
    return run(...values);
  }
  function product(): number {
    let value = part();
    for (;;) {
      if (take("*")) value *= part();
      else if (take("/")) value /= part();
      else return value;
    }
  }
  function sum(): number {
    let value = product();
    for (;;) {
      if (take("+")) value += product();
      else if (take("-")) value -= product();
      else return value;
    }
  }
  if (tokens.length > 200) throw bad();
  const value = sum();
  if (at !== tokens.length) throw bad();
  if (missing || !Number.isFinite(value)) return null;
  return Number(value.toFixed(6));
}
