"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { ActionResult } from "@/lib/action-result";
import { KINDS, type Recipe } from "@/lib/engine/types";
import { app, change, email, failed, id, limitGemini, limitVisitor, prose, read, text } from "@/lib/server/action";
import { checkCode, resendCode, sendResetCode, sendSignupCode } from "@/lib/server/codes";
import { removeAccount, startConnection } from "@/lib/server/composio";
import { UserError } from "@/lib/server/errors";
import { checkPassword, hashPassword } from "@/lib/server/password";
import { clearOldLimits, limit } from "@/lib/server/rate-limit";
import { endSession, keyedHash, startSession } from "@/lib/server/session";
import { findInApp, readFile, tidy } from "@/lib/server/reader";
import * as recordings from "@/lib/server/recordings";
import * as team from "@/lib/server/team";
import * as work from "@/lib/server/work";

const newPassword = z.string().min(12, "Use a password of at least 12 characters.").max(200, "The password is too long.");
const code = z.string().transform((value) => value.replace(/\s/g, "")).pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code."));

export async function createWorkspace(data: FormData): Promise<ActionResult | void> {
  try {
    await limitVisitor("create", 5);
    await limit("create:everyone", 200, 3600);
    const input = read(
      z.object({
        workspace: text("company name", 1, 80), name: text("name", 1, 80), email,
        password: newPassword,
      }),
      Object.fromEntries(data),
    );
    await clearOldLimits();
    const { password, ...rest } = input;
    await sendSignupCode({ ...rest, passwordHash: await hashPassword(password) });
  } catch (error) {
    return failed(error);
  }
  redirect("/verify");
}

/** The workspace exists only once the code is right. */
export async function verifyEmail(data: FormData): Promise<ActionResult | void> {
  try {
    const input = read(z.object({ code }), Object.fromEntries(data));
    const { email, signup } = await checkCode("signup", input.code);
    if (!signup) throw new UserError("Sign up again to get a new code.");
    await startSession(await work.createWorkspace({ ...signup, email }));
  } catch (error) {
    return failed(error);
  }
  redirect("/requests");
}

export async function sendCodeAgain(): Promise<ActionResult> {
  try {
    await limitVisitor("resend", 10);
    await resendCode();
    return { ok: true, message: "New code sent." };
  } catch (error) {
    return failed(error);
  }
}

export async function forgotPassword(data: FormData): Promise<ActionResult | void> {
  try {
    await limitVisitor("reset", 10);
    const input = read(z.object({ email }), Object.fromEntries(data));
    await clearOldLimits();
    // Sent after the answer, so the wait does not show whether the account exists.
    const send = await sendResetCode(input.email);
    after(() => send().catch(() => console.error("Reset email failed")));
  } catch (error) {
    return failed(error);
  }
  redirect("/reset-password");
}

export async function resetPassword(data: FormData): Promise<ActionResult | void> {
  try {
    const input = read(z.object({ code, password: newPassword }), Object.fromEntries(data));
    const { email, userId } = await checkCode("reset", input.code);
    if (!userId) throw new UserError("Ask for a new code.");
    await team.setPassword(userId, email, await hashPassword(input.password));
    await startSession(userId);
  } catch (error) {
    return failed(error);
  }
  redirect("/requests");
}

export async function joinWorkspace(data: FormData): Promise<ActionResult | void> {
  try {
    await limitVisitor("join", 20);
    const input = read(z.object({ token: z.string().max(100), name: text("name", 1, 80), password: newPassword }), Object.fromEntries(data));
    if (!(await team.getInvite(input.token))) throw new UserError(team.INVITE_GONE);
    await limit(`join:${keyedHash(input.token)}`, 10, 600);
    await startSession(await team.acceptInvite(input.token, input.name, await hashPassword(input.password)));
  } catch (error) {
    return failed(error);
  }
  redirect("/requests");
}

const teamRole = z.enum(["engineer", "lead"]);
export async function inviteMember(data: FormData) {
  return change(z.object({ email, role: teamRole }), Object.fromEntries(data), team.invite);
}
export async function cancelInvite(data: FormData) {
  return change(z.object({ inviteId: id }), Object.fromEntries(data), (user, input) => team.cancelInvite(user, input.inviteId));
}
export async function changeRole(data: FormData) {
  return change(z.object({ memberId: id, role: teamRole }), Object.fromEntries(data), team.changeRole);
}
export async function removeMember(data: FormData) {
  return change(z.object({ memberId: id }), Object.fromEntries(data), (user, input) => team.removeMember(user, input.memberId));
}

export async function signIn(data: FormData): Promise<ActionResult | void> {
  try {
    const input = read(z.object({ email, password: z.string().min(1, "Enter your password.").max(200, "The password is too long.") }), Object.fromEntries(data));
    await limitVisitor("sign-in", 30);
    await limit(`sign-in:${keyedHash(input.email)}`, 10, 600);
    const [user] = await db.select({ id: users.id, hash: users.passwordHash }).from(users).where(eq(users.email, input.email));
    if (!(await checkPassword(input.password, user?.hash))) throw new UserError("The email or password is wrong.");
    await startSession(user.id);
  } catch (error) {
    return failed(error);
  }
  redirect("/requests");
}

export async function signOut() {
  await endSession();
  redirect("/sign-in");
}

const key = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,49}$/).refine((value) => !(value in {}));
const recipe = z.object({
  sources: z.array(z.object({ key, name: text("source name", 1, 80), text: prose("saved text", 60_000) })).max(6, "Use 6 sources or fewer."),
  fields: z.array(z.object({
    key, label: text("field name", 1, 80), kind: z.enum(KINDS), guide: prose("guide", 1000), source: z.string().max(50), formula: prose("formula", 500),
  })).max(40, "Use 40 fields or fewer."),
  output: prose("finished work", 20_000),
  steps: z.array(text("step", 1, 300)).max(40, "Use 40 steps or fewer."),
}) satisfies z.ZodType<Recipe>;

export async function saveRecipe(data: FormData): Promise<ActionResult | void> {
  let saved = "";
  const given = Object.fromEntries(data);
  const result = await change(
    z.object({ recipeId: id.optional(), versionId: id.optional(), recordingId: id.optional(), name: text("name of the work", 1, 120), recipe }),
    { ...given, recipe: parseJson(given.recipe) },
    async (user, input) => {
      if (input.recipeId) await limitGemini(user);
      saved = await work.saveRecipe(user, input);
      return "";
    },
  );
  if (result.ok) redirect(`/recipes/${saved}`);
  return result;
}
function parseJson(value: unknown): unknown {
  try { return JSON.parse(String(value)); } catch { return null; }
}

export async function startRecording(data: FormData): Promise<ActionResult | void> {
  let started = "";
  const result = await change(z.object({ name: text("name of the work", 1, 120) }), Object.fromEntries(data), async (user, input) => {
    started = await recordings.startRecording(user, input.name);
    return "";
  });
  if (result.ok) redirect(`/recipes/record/${started}`);
  return result;
}
export async function addNote(data: FormData) {
  return change(z.object({ recordingId: id, note: text("note", 1, 1000) }), Object.fromEntries(data), async (user, input) => {
    await recordings.addStep(user, input.recordingId, { note: input.note });
    return "Note added.";
  });
}
export async function removeStep(data: FormData) {
  return change(z.object({ recordingId: id, stepId: id }), Object.fromEntries(data), (user, input) => recordings.removeStep(user, input.recordingId, input.stepId));
}
export async function finishRecording(data: FormData) {
  return change(z.object({ recordingId: id }), Object.fromEntries(data), async (user, input) => {
    await limitGemini(user);
    await recordings.finishRecording(user, input.recordingId);
    return "Recipe written. Check it before you save it.";
  });
}
export async function deleteRecording(data: FormData): Promise<ActionResult | void> {
  const result = await change(z.object({ recordingId: id }), Object.fromEntries(data), (user, input) => recordings.deleteRecording(user, input.recordingId));
  if (result.ok) redirect("/recipes");
  return result;
}

/** Shows what a connected app holds, so the person can check it before it is used. */
export async function findRecord(data: FormData): Promise<ActionResult & { text?: string }> {
  let found = "";
  const result = await change(z.object({ app, wanted: text("record", 2, 500) }), Object.fromEntries(data), async (user, input) => {
    await limitGemini(user);
    found = await findInApp(user.workspaceId, input.app, input.wanted);
    return "Record found.";
  });
  return result.ok ? { ...result, text: found } : result;
}

export async function createJob(data: FormData): Promise<ActionResult | void> {
  let created = "";
  const rows = data.getAll("source").map((source) => ({ source, origin: data.get(`${source}.origin`), text: data.get(`${source}.text`) ?? "", file: data.get(`${source}.file`) }));
  const result = await change(
    z.object({
      recipeId: id, title: text("title", 1, 120), client: text("client", 1, 120),
      sources: z.array(z.object({ source: key, origin: text("origin", 1, 200), text: z.string(), file: z.instanceof(File).nullable() })).max(6),
    }),
    { ...Object.fromEntries(data), sources: rows },
    async (user, input) => {
      await limitGemini(user);
      const sources = await Promise.all(input.sources.map(async ({ source, origin, text, file }) =>
        file?.size ? { source, origin: read(z.string().max(200, "The file name is too long."), file.name), text: await readFile(file) } : { source, origin, text: tidy(text) }));
      created = await work.createJob(user, { ...input, sources });
      return "";
    },
  );
  if (result.ok) redirect(`/work/${created}`);
  return result;
}

export async function correctValue(data: FormData) {
  return change(
    z.object({ jobId: id, draftId: id, field: key, source: z.union([key, z.literal("").transform(() => undefined)]).optional(), value: prose("value", 20_000).optional(), reason: text("reason", 5, 500) }),
    Object.fromEntries(data),
    async (user, input) => {
      await limitGemini(user);
      return work.correct(user, input);
    },
  );
}

export async function signOffWork(data: FormData) {
  return change(z.object({ jobId: id, draftId: id }), Object.fromEntries(data), work.signOff);
}

const version = z.object({ versionId: id });
export async function approveVersion(data: FormData) {
  return change(version, Object.fromEntries(data), async (user, input) => {
    await limitGemini(user);
    return work.approveVersion(user, input.versionId);
  });
}
export async function rejectVersion(data: FormData) {
  return change(version, Object.fromEntries(data), (user, input) => work.rejectVersion(user, input.versionId));
}
export async function restoreVersion(data: FormData) {
  return change(version, Object.fromEntries(data), async (user, input) => {
    await limitGemini(user);
    return work.restoreVersion(user, input.versionId);
  });
}

export async function connectApp(data: FormData): Promise<ActionResult | void> {
  let url = "";
  const values = Object.fromEntries([...data].filter((row): row is [string, string] => row[0].startsWith("field.") && typeof row[1] === "string").map(([key, value]) => [key.slice(6), value.trim().slice(0, 10_000)]));
  const result = await change(z.object({ app, mode: z.string().max(40) }), Object.fromEntries(data), async (user, input) => {
    work.requireLead(user);
    url = await startConnection(user.workspaceId, input.app, input.mode, values);
    await work.record(db, user, "app.connect", input.app);
    return "";
  });
  if (result.ok) redirect(url);
  return result;
}

export async function disconnectApp(data: FormData) {
  return change(z.object({ accountId: z.string().min(1).max(100) }), Object.fromEntries(data), async (user, input) => {
    work.requireLead(user);
    await work.record(db, user, "app.disconnect", await removeAccount(user.workspaceId, input.accountId));
    return "Account disconnected.";
  });
}
