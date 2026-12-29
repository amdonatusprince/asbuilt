import type { RouteStep } from "@/db/schema";

export type Happened = { kind: string; teamId: string | null; text: string };

/** The teams a request really went through. A move to the right team replaces the wrong one instead of adding a step. */
export function pathOf(events: Happened[]): RouteStep[] {
  const path: RouteStep[] = [];
  for (const { kind, teamId, text } of events) {
    if (!teamId) continue;
    if (kind === "sorted" && !path.length) path.push({ teamId, why: "" });
    else if (kind === "assigned") path.splice(-1, 1, { teamId, why: path.at(-1)?.why ?? "" });
    else if (kind === "handoff" && path.at(-1)?.teamId !== teamId) path.push({ teamId, why: text });
  }
  return path;
}

const flat = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
export const sameText = (a: string, b: string) => flat(a) === flat(b);

/** What the people did differently from the routine, in plain words. Empty means Asbuilt would have done the same. */
export function differences(input: { route: RouteStep[]; actual: RouteStep[]; team: (id: string) => string; corrected: string[]; prepared: string | null; sent: string }) {
  const { route, actual, team, corrected, prepared, sent } = input;
  const names = (steps: RouteStep[]) => steps.map((step) => team(step.teamId)).join(", then ") || "no team";
  const found: string[] = [];
  if (names(route) !== names(actual)) found.push(`It went to ${names(actual)}. The routine says ${names(route)}.`);
  found.push(...corrected.map((label) => `A person changed ${label}.`));
  if (prepared === null) found.push("Asbuilt had no answer prepared.");
  else if (!corrected.length && !sameText(prepared, sent)) found.push("A person rewrote the answer.");
  return found;
}

/** How many requests in a row the routine got right, newest first. What it did alone says nothing about whether people agree. */
export function inARow(runs: { matched: boolean; automatic: boolean }[]) {
  const watched = runs.filter((run) => !run.automatic);
  const miss = watched.findIndex((run) => !run.matched);
  return miss < 0 ? watched.length : miss;
}

/** The team that comes next in the routine, if the request has followed it so far. */
export function nextStep(route: RouteStep[], path: RouteStep[]) {
  const followed = path.every((step, index) => route[index]?.teamId === step.teamId);
  return followed ? route[path.length] ?? null : null;
}

/** A lead's own words that always stop Asbuilt, whatever Gemini thinks. */
export function stopWord(words: string[], text: string) {
  const plain = ` ${text.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  return words.find((word) => plain.includes(` ${word.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `)) ?? null;
}
