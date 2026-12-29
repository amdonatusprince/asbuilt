import { describe, expect, it } from "vitest";
import { calculate } from "@/lib/engine/formula";
import { prove, type PastJob } from "@/lib/engine/prove";
import type { Field, Recipe } from "@/lib/engine/types";
import { adjust, check, clean, finish, others, prepare, questions, same, supported } from "@/lib/engine/work";

const field = (part: Partial<Field>): Field => ({ key: "size", label: "Size", kind: "number", guide: "", source: "a", formula: "", ...part });
const recipe: Recipe = {
  sources: [{ key: "a", name: "A", text: "" }, { key: "b", name: "B", text: "" }],
  fields: [field({}), field({ key: "double", label: "Double", kind: "formula", source: "", formula: "{Size} * 2" })], output: "{Size} and {Double}", steps: [],
};
const readings = { found: { a: { size: { value: "3", quote: "3 m" } }, b: { size: { value: "4", quote: "4 m" } } }, written: {} };

describe("calculation", () => {
  const values: Record<string, number> = { Hours: 7, "Day rate": 1.005 };
  const run = (text: string) => calculate(text, (label) => values[label] ?? null);
  it("follows the order of arithmetic", () => {
    expect(run("2 + 3 * 4")).toBe(14);
    expect(run("-(2 + 3) * {Hours} / 2")).toBe(-17.5);
    expect(run("max(1, {Hours}, 3) - up(1.2)")).toBe(5);
    expect(run("round({Day rate} * 100) + round(2.345, 2)")).toBe(102.35);
    expect(run("0.1 + 0.2")).toBe(0.3);
  });
  it("chooses between two answers", () => {
    expect(run("if({Hours} >= 7, 10, 20) + if(1 = 2, 1, 2)")).toBe(12);
    expect(run("if({Hours} < 7, 10, if({Hours} > 6, 3, 4))")).toBe(3);
  });
  it("gives no answer when a value is missing or can't be worked out", () => {
    expect(run("{Unknown} + 1")).toBeNull();
    expect(run("1 / 0")).toBeNull();
  });
  it("refuses anything that is not arithmetic", () => {
    for (const bad of ["", "2 +", "(1", "1 2", "process.exit()", "constructor(1)", "alert(1)", "if(1, 2, 3)", "if(1 < 2, 3)", "1 < 2", "2 ** 3", "a"]) expect(() => run(bad), bad).toThrow("Check the formula");
  });
});

describe("values", () => {
  it("reads one number however it is written", () => {
    expect(clean("number", "£1,200.50")).toBe("1200.5");
    expect(clean("number", "12 m")).toBeNull();
    expect(clean("date", "2026-02-30")).toBeNull();
    expect(same("number", "1,200", "1200.0")).toBe(true);
    expect(same("text", "Unit  A", "unit a")).toBe(true);
    expect(same("text", undefined, "a")).toBe(false);
  });
  it("trusts a value only with a real quote that holds it", () => {
    const source = "Total due:\n£1,200.50 by 3 March 2026";
    expect(supported("number", "1200.5", "£1,200.50", source)).toBe(true);
    expect(supported("number", "1300", "£1,200.50", source)).toBe(false);
    expect(supported("number", "1200.5", "Total 1,200.50", source)).toBe(false);
    expect(supported("date", "2026-03-03", "by 3 March 2026", source)).toBe(true);
    expect(supported("date", "2026-04-09", "by 3 March 2026", source)).toBe(false);
    expect(supported("text", "Total due", "", source)).toBe(false);
  });
});

describe("adjusted values", () => {
  it("allows only numbers from the quote and the rule", () => {
    expect(adjust("4", "4 + 1", "a 4 day job", "Add 1 day for a diver")).toBe("5");
    expect(adjust("1200", "1200 * 1.1", "£1,200", "Add 10%, so multiply by 1.1")).toBe("1320");
    expect(adjust("4", "4 + 2", "a 4 day job", "Add 1 day for a diver")).toBeNull();
    expect(adjust("4", "1 + 1", "a 4 day job", "Add 1 day")).toBeNull();
    expect(adjust("4", "4 +", "a 4 day job", "")).toBeNull();
  });
  it("lets a rule name the word to use", () => {
    expect(supported("text", "Marine", "harbour wall", "the harbour wall", "Use Marine for harbours")).toBe(true);
    expect(supported("text", "Marine", "harbour wall", "the harbour wall")).toBe(false);
  });
});

describe("recipe", () => {
  it("prepares values and finished work", () => {
    const values = prepare(recipe, readings);
    expect(finish(recipe, values)).toBe("3 and 6");
    expect(finish(recipe, prepare(recipe, readings, { size: { source: "b" } }))).toBe("4 and 8");
    expect(finish(recipe, prepare(recipe, readings, { size: { value: "5" } }))).toBe("5 and 10");
    expect(finish({ ...recipe, fields: [field({ kind: "date" })], output: "By {Size}" }, prepare(recipe, readings, { size: { value: "2027-03-01" } }))).toBe("By 1 March 2027");
    expect(finish(recipe, {})).toBe("[Size missing] and [Double missing]");
  });
  it("points at sources that disagree until a person decides", () => {
    expect(others(recipe, readings, recipe.fields[0], "3")).toMatchObject([{ name: "B", value: "4" }]);
    expect(questions(recipe, readings).map((row) => row.key)).toEqual(["size"]);
    expect(questions(recipe, readings, { size: { source: "a" } })).toEqual([]);
  });
  it("refuses one that can't work", () => {
    const bad = (part: Partial<Recipe>) => () => check({ ...recipe, ...part });
    expect(check(recipe)).toBe(recipe);
    expect(bad({ fields: [...recipe.fields].reverse() })).toThrow("must be a number above it");
    expect(bad({ fields: [field({}), field({ key: "other" })] })).toThrow("Two fields are called Size");
    expect(bad({ fields: [field({ source: "z" })] })).toThrow("Choose a source");
    expect(bad({ output: "{Unknown}" })).toThrow("not a field");
    expect(bad({ sources: [] })).toThrow("at least one source");
  });
});

describe("proof", () => {
  const job = (approved: string, current?: string, proposed?: string): PastJob => ({ id: approved, reference: approved, approved, current, proposed });
  it("passes a change that breaks nothing", () => {
    expect(prove(field({}), [job("1", "1", "1"), job("2", "3", "2")])).toMatchObject({ currentMatches: 1, proposedMatches: 2, broken: 0, passes: true });
  });
  it("fails a change that breaks past work, even when it matches more", () => {
    expect(prove(field({}), [job("1", "1", "9"), job("2", "3", "2"), job("4", "3", "4")])).toMatchObject({ proposedMatches: 2, broken: 1, passes: false });
  });
  it("leaves out long writing, which code can't compare", () => {
    expect(prove(field({ kind: "written" }), [job("a ".repeat(60)), job("High", "Low", "high")]).results).toHaveLength(1);
  });
});
