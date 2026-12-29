import "server-only";
import { z } from "zod";
import type { RouteStep } from "@/db/schema";
import { check, finish, prepare } from "@/lib/engine/work";
import { WorkError, type Recipe } from "@/lib/engine/types";
import { ask, data, type Part } from "./gemini";
import { learned, readFields, RECIPE_RULES, toRecipe } from "./reader";

const pictures = (photos: Buffer[]): Part[] => photos.map((photo) => ({ type: "image", data: photo.toString("base64"), mime_type: "image/jpeg" }));
const line = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);

/** Asbuilt always stops for these. A lead adds the company's own on top. */
const DANGER = [
  "Set danger to true when anyone could be hurt or is in danger, when there is fire, smoke, a leak, a smell of fuel or gas, exposed electricity or damage that could get worse, when essential services such as a hospital or water supply could fail,",
  "when there is a threat, a legal claim or a possible crime, or when the company's own rule says to stop.",
  "Always set it to true when a photo shows an active alarm, a fault, a leak or damage that the customer's own words don't mention, because they may not have noticed it. When unsure whether it is dangerous, set it to true.",
  "An ordinary fault, question, visit or quotation is not dangerous. danger_reason is one short plain sentence for the person who takes over.",
].join(" ");

export async function sort(input: {
  subject: string; message: string; photos: Buffer[]; stopRule: string;
  teams: { name: string; handles: string }[]; routines: { name: string; guide: string }[];
}) {
  const reply = await ask(z.object({
    summary: z.string(), photo: z.string(), danger: z.boolean(), danger_reason: z.string(), urgent: z.boolean(), routine: z.string(), team: z.string(), why: z.string(),
  }), {
    // Someone may be in danger, so a slow answer counts as no answer and a person is told.
    wait: 20_000,
    system: [
      "You read a new request a customer sent to a company, and decide who should see it first.",
      "summary: what the customer wants, in one short sentence.",
      "photo: what the photos show that matters for this request, in one or two sentences, including any text on labels. Empty without photos.",
      DANGER,
      "urgent: whether the customer needs an answer today.",
      "routine: the exact name of the routine whose guide clearly fits this request, or empty. Leave it empty when anything important about the request falls outside the guide.",
      "team: the exact name of the team that should see it first, or empty when none fits. why: one short sentence on why that team.",
    ].join(" "),
    parts: [{ type: "text", text: [
      data("teams", JSON.stringify(input.teams.map(({ name, handles }) => ({ name, handles })))),
      data("routines", JSON.stringify(input.routines.map(({ name, guide }) => ({ name, guide })))),
      input.stopRule && data("the company's own rule for when to stop", input.stopRule),
      data("request", `Subject: ${input.subject}\n\n${input.message}`),
    ].filter(Boolean).join("\n\n") }, ...pictures(input.photos)],
  });
  return { ...reply, summary: line(reply.summary, 300), photo: line(reply.photo, 1000), danger_reason: line(reply.danger_reason, 300), why: line(reply.why, 300) };
}

/** A second opinion on an answer, just before it would be sent without a person. */
export async function judge(input: { request: string; answer: string; guide: string; stopRule: string }) {
  const reply = await ask(z.object({ safe_to_send: z.boolean(), problem: z.string() }), {
    deep: true,
    system: [
      "An automatic answer is about to be sent to a customer of a company without anyone reading it. You are the last check.",
      "Set safe_to_send to false when the request could be dangerous, when it isn't the kind of request the guide describes, when the customer asks for something the answer ignores or gets wrong,",
      "when the answer contradicts the request, or when the text looks broken. Prices, times and terms in the answer come from the company's own records, so don't question them because the request doesn't mention them.",
      "problem: one short plain sentence, or empty.",
    ].join(" "),
    parts: [{ type: "text", text: [
      data("guide for this kind of request", input.guide), input.stopRule && data("the company's own rule for when to stop", input.stopRule),
      data("request", input.request), data("answer", input.answer),
    ].filter(Boolean).join("\n\n") }],
  });
  return { ...reply, problem: line(reply.problem, 300) };
}

const routine = z.object({ same_as: z.string(), repeatable: z.boolean(), name: z.string(), guide: z.string(), steps_why: z.array(z.string()) });

/** Watches how people dealt with one request and writes down how to do the next one. A lead checks it before it is used. */
export async function learnRoutine(input: {
  source: string; path: { team: string; why: string }[]; notes: { team: string; text: string }[]; sent: string; known: { name: string; guide: string }[]; withRecipe: boolean;
}) {
  const kind = await ask(routine, {
    deep: true,
    system: [
      "People at a company just answered a customer's request. Describe this kind of request so the next one can be recognized.",
      "same_as: the exact name of a known routine that already covers this kind of request, or empty.",
      "repeatable: false when this was a one-off that no future request will look like.",
      "name: two to five plain words for this kind of request. guide: one to three sentences on how to recognize it, and what would make a request different enough that it doesn't belong. Never use this customer's own details.",
      "steps_why: for each team in the path, in order, one short sentence on what that team does for this kind of request.",
    ].join(" "),
    parts: [{ type: "text", text: [
      data("known routines", JSON.stringify(input.known)), data("request", input.source),
      data("path", JSON.stringify(input.path)), data("notes from the teams", input.notes.map((row) => `${row.team}: ${row.text}`).join("\n\n")), data("answer that was sent", input.sent),
    ].join("\n\n") }],
  });
  if (!kind.repeatable || input.known.some((row) => row.name === kind.same_as) || !line(kind.name, 80) || !line(kind.guide, 1000)) return null;
  const found = {
    name: line(kind.name, 80), guide: line(kind.guide, 1000),
    why: input.path.map((step, index) => line(kind.steps_why[index] ?? step.why, 300) || step.why),
  };
  return { ...found, draft: input.withRecipe ? await learnAnswer(found, input) : null };
}

async function learnAnswer(kind: { name: string; guide: string }, input: { source: string; notes: { team: string; text: string }[]; sent: string }) {
  let problem = "";
  for (let attempt = 1; ; attempt += 1) {
    const reply = await ask(learned, {
      deep: true,
      system: [
        "People at a company answered a customer's request. Write a reusable recipe that produces the same kind of answer for the next request of this kind.",
        "sources: the first source is always the customer's request, named Customer request, with same_every_time false. It is the only thing that will be new next time. The notes from the teams will not exist next time, so whatever they hold that the firm reuses must go into the recipe.",
        ...RECIPE_RULES,
        "A price list, rate or standard time in the notes is reference material: give it its own source with same_every_time true, copied word for word. A field that must match the request to one line of it, such as the hours for a kind of job, is best read as a number from that source, with a guide that says how to pick the line.",
        "Numbers that people worked out must be formula fields, so nobody has to do the sum again.",
        "guide: how to find or decide the value next time, including the rule the teams followed and what to do when the request doesn't say.",
        "output: the answer that was sent, with {Field name} where each value goes and this customer's details removed. Keep its wording and line breaks. If the sent answer greets the customer by name, use a field for the name.",
        "steps: what the teams did, in order, one short plain sentence each.",
      ].join(" "),
      parts: [{ type: "text", text: [
        data("kind of request", `${kind.name}. ${kind.guide}`), data("Customer request", input.source),
        data("notes from the teams", input.notes.map((row) => `${row.team}: ${row.text}`).join("\n\n")), data("answer that was sent", input.sent),
        problem && `Your last recipe couldn't be used. ${problem} Write it again without that problem.`,
      ].filter(Boolean).join("\n\n") }],
    });
    const recipe = toRecipe(reply);
    try {
      check(recipe);
    } catch (error) {
      if (!(error instanceof WorkError) || attempt === 3) throw error;
      problem = error.message;
      continue;
    }
    return { recipe, sent: input.sent, replay: await replay(recipe, input.source) };
  }
}

/** What the recipe would have answered to the request it was learned from, for a lead to compare. */
export async function replay(recipe: Recipe, source: string) {
  const open = recipe.sources.find((row) => !row.text) ?? recipe.sources[0];
  const readings = await readFields(recipe, recipe.sources.flatMap((row) => (row === open ? [{ source: row.key, text: source }] : row.text ? [{ source: row.key, text: row.text }] : [])));
  return finish(recipe, prepare(recipe, readings));
}

export const withWhy = (path: RouteStep[], why: string[]): RouteStep[] => path.map((step, index) => ({ teamId: step.teamId, why: why[index] || step.why }));
