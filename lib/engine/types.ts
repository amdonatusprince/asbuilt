/** How a field gets its value. Nothing here is specific to one kind of work. */
export const KINDS = ["text", "number", "date", "written", "formula"] as const;
export type Kind = (typeof KINDS)[number];

export type Field = {
  /** Never changes, so past work still lines up after a rename. */
  key: string;
  label: string;
  kind: Kind;
  /** What to look for or how to write it, in plain words. This is what a correction improves. */
  guide: string;
  /** The source to trust. Only for text, number and date. */
  source: string;
  /** Only for formula, such as {Hours} * {Rate}. */
  formula: string;
};
/** `text` is set when the source is the same every time, such as a price list. */
export type Source = { key: string; name: string; text: string };

export type Recipe = {
  sources: Source[];
  fields: Field[];
  /** The finished work, with {Field name} where each value goes. */
  output: string;
  /** What the person did, in order. */
  steps: string[];
};

/** `sum` is set when the guide says to adjust what the source says, such as 4 + 1. */
export type Reading = { value: string; quote: string; sum?: string };
/** Everything Gemini found, by source then field, and what it wrote. Kept so past work can be replayed. */
export type Readings = { found: Record<string, Record<string, Reading>>; written: Record<string, string> };

/** What a person decided on one job: another source, or their own value. */
export type Fix = { source: string } | { value: string };
export type Fixes = Record<string, Fix>;

export type Value = Reading & { source: string | null; by: "source" | "gemini" | "formula" | "person" };
/** A field with no value is left out. */
export type Values = Record<string, Value>;

/** Work that can't be done as asked. The message is safe to show. */
export class WorkError extends Error {}

export const isRead = (field: Pick<Field, "kind">) => field.kind === "text" || field.kind === "number" || field.kind === "date";
