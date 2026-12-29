"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { change, email, failed, id, limitGemini, limitVisitor, prose, read, text } from "@/lib/server/action";
import { UserError } from "@/lib/server/errors";
import * as forms from "@/lib/server/forms";
import * as requests from "@/lib/server/requests";
import * as routines from "@/lib/server/routines";
import * as teams from "@/lib/server/teams";

const values = (data: FormData) => Object.fromEntries(data);
const checked = z.literal("on").optional().transform((value) => value === "on");
const required = (label: string, max: number) => prose(label, max).refine((value) => value.length > 0, `Enter the ${label}.`);
/** Work that goes on after the page has its answer. */
const later = (run: () => Promise<unknown>) => after(() => run().catch((error) => console.error("Later work failed", error instanceof Error ? error.name : "unknown")));

// The public form

export async function submitRequest(data: FormData): Promise<ActionResult | void> {
  let url = "";
  try {
    await limitVisitor("form", 10);
    // Only a program fills in a field nobody can see.
    if (data.get("website")) throw new Error("bot");
    const input = read(z.object({
      slug: z.string().max(60), name: text("name", 1, 80), email, company: text("company", 0, 120), phone: text("phone number", 0, 40),
      subject: text("subject", 1, 120), message: required("message", 5000), photos: z.array(z.instanceof(File)).max(forms.MAX_PHOTOS, `Add up to ${forms.MAX_PHOTOS} photos.`),
    }), { ...values(data), photos: data.getAll("photos") });
    if (input.photos.some((photo) => photo.size > forms.MAX_PHOTO)) throw new UserError("A photo is too large.");
    const { slug, subject, message, photos, ...contact } = input;
    const requestId = await forms.submit(slug, { contact, subject, message, photos: await Promise.all(photos.map(async (photo) => Buffer.from(await photo.arrayBuffer()))) });
    later(() => Promise.all([requests.handle(requestId), requests.acknowledge(requestId)]));
    url = new URL(forms.followUrl(requestId)).pathname;
  } catch (error) {
    return failed(error);
  }
  redirect(url);
}

export async function writeAgain(data: FormData): Promise<ActionResult> {
  try {
    await limitVisitor("follow", 20);
    const input = read(z.object({ token: z.string().max(100), message: required("message", 5000) }), values(data));
    const requestId = await forms.writeAgain(input.token, input.message);
    later(() => requests.handle(requestId));
    // An answered request isn't checked for news, so the page has to be told about their own message.
    refresh();
    return { ok: true, message: "Message sent." };
  } catch (error) {
    return failed(error);
  }
}

// Setting it up

export async function saveForm(data: FormData) {
  return change(z.object({ title: text("title", 1, 120), intro: prose("introduction", 1000), open: checked }), values(data), forms.saveForm);
}
export async function saveStop(data: FormData) {
  const words = z.string().transform((value) => [...new Set(value.split(/[\n,]/).map((word) => word.trim()).filter(Boolean))]).pipe(z.array(z.string().max(60, "Keep each word or phrase under 60 characters.")).max(100, "Use 100 words or fewer."));
  return change(z.object({ stopTeamId: z.uuid("Choose the team that takes these requests."), stopWords: words, stopRule: prose("rule", 2000) }), values(data), forms.saveStop);
}
export async function pauseAll(data: FormData) {
  return change(z.object({ paused: z.enum(["yes", "no"]) }), values(data), (user, input) => forms.pause(user, input.paused === "yes"));
}
export async function saveTeam(data: FormData) {
  return change(z.object({ teamId: id.optional(), name: text("team name", 1, 60), handles: required("description", 1000), members: z.array(id).max(500) }), { ...values(data), members: data.getAll("members") }, teams.saveTeam);
}
export async function deleteTeam(data: FormData) {
  return change(z.object({ teamId: id }), values(data), (user, input) => teams.deleteTeam(user, input.teamId));
}

// Handling a request

const request = z.object({ requestId: id });
export async function takeRequest(data: FormData) {
  return change(request, values(data), (user, input) => requests.take(user, input.requestId));
}
export async function passRequest(data: FormData) {
  return change(z.object({ requestId: id, teamId: z.uuid("Choose a team."), why: required("note", 5000), wrong: checked }), values(data), requests.pass);
}
export async function addRequestNote(data: FormData) {
  return change(z.object({ requestId: id, note: required("note", 5000) }), values(data), requests.note);
}
export async function readRequestAgain(data: FormData) {
  return change(request, values(data), async (user, input) => {
    await limitGemini(user);
    const message = await requests.readAgain(user, input.requestId);
    later(() => requests.handle(input.requestId));
    return message;
  });
}
export async function prepareAnswer(data: FormData) {
  return change(z.object({ requestId: id, recipeId: z.uuid("Choose a recipe.") }), values(data), async (user, input) => {
    await limitGemini(user);
    return requests.prepareAnswer(user, input);
  });
}
export async function sendAnswer(data: FormData) {
  return change(z.object({ requestId: id, answer: required("answer", 20_000) }), values(data), async (user, input) => {
    const { first, message } = await requests.reply(user, input);
    if (first) later(() => routines.observe(user, input.requestId));
    return message;
  });
}
export async function markWrong(data: FormData) {
  return change(z.object({ requestId: id, why: text("reason", 5, 500) }), values(data), requests.markWrong);
}

// Routines

const details = z.object({ routineId: id, name: text("name", 1, 80), guide: required("description", 1000), needed: z.coerce.number().pipe(z.union(routines.NEEDED.map((value) => z.literal(value)))) });
export async function acceptRoutine(data: FormData) {
  return change(details, values(data), routines.acceptRoutine);
}
export async function saveRoutine(data: FormData) {
  return change(details, values(data), routines.saveRoutine);
}
export async function useRoute(data: FormData) {
  return change(z.object({ routineId: id, requestId: id }), values(data), routines.useRoute);
}
export async function permitRoutine(data: FormData) {
  return change(z.object({ routineId: id, allow: z.enum(["yes", "no"]) }), values(data), (user, input) => routines.permit(user, { routineId: input.routineId, allow: input.allow === "yes" }));
}
export async function deleteRoutine(data: FormData): Promise<ActionResult | void> {
  const result = await change(z.object({ routineId: id }), values(data), (user, input) => routines.deleteRoutine(user, input.routineId));
  if (result.ok) redirect("/routines");
  return result;
}
