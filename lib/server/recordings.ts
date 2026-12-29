import "server-only";
import { and, asc, count, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { seal } from "@/db/sealed";
import * as s from "@/db/schema";
import { UserError } from "./errors";
import { learnRecipe } from "./reader";
import type { CurrentUser } from "./session";
import { requireLead } from "./work";

export const MAX_SCREENS = 40;
const MAX_NOTES = 60;
export const KEEP_DAYS = 7;
export const MAX_IMAGE = 350_000;

const mine = (user: CurrentUser, id: string) => and(eq(s.recordings.id, id), eq(s.recordings.userId, user.id), eq(s.recordings.workspaceId, user.workspaceId));

export async function startRecording(user: CurrentUser, name: string) {
  requireLead(user);
  // Screens can show anything, so a recording nobody finished is not kept.
  await db.delete(s.recordings).where(lt(s.recordings.createdAt, new Date(Date.now() - KEEP_DAYS * 86_400_000)));
  const [row] = await db.insert(s.recordings).values({ workspaceId: user.workspaceId, userId: user.id, name }).returning({ id: s.recordings.id });
  return row.id;
}

/** Only the person who made a recording can open it, because it shows their screen. */
export async function getRecording(user: CurrentUser, id: string) {
  const [recording] = await db.select().from(s.recordings).where(mine(user, id));
  if (!recording) return null;
  const steps = await db.select({ id: s.recordingSteps.id, kind: s.recordingSteps.kind, note: s.recordingSteps.note, createdAt: s.recordingSteps.createdAt })
    .from(s.recordingSteps).where(eq(s.recordingSteps.recordingId, id)).orderBy(asc(s.recordingSteps.createdAt), sql`${s.recordingSteps}.rowid`);
  return { ...recording, steps };
}

export async function listRecordings(user: CurrentUser) {
  return db.select({ id: s.recordings.id, name: s.recordings.name, createdAt: s.recordings.createdAt, learned: sql<boolean>`${s.recordings.draft} is not null`.mapWith(Boolean) })
    .from(s.recordings).where(and(eq(s.recordings.userId, user.id), eq(s.recordings.workspaceId, user.workspaceId))).orderBy(desc(s.recordings.createdAt)).limit(10);
}

export async function addStep(user: CurrentUser, id: string, step: { note: string } | { image: Buffer }) {
  return db.transaction(async (tx) => {
    const [recording] = await tx.select().from(s.recordings).where(mine(user, id));
    if (!recording) throw new UserError("This is no longer available.");
    if (recording.draft) throw new UserError("This recording has ended.");
    const kind = "image" in step ? "screen" : "note";
    const [{ total }] = await tx.select({ total: count() }).from(s.recordingSteps).where(and(eq(s.recordingSteps.recordingId, id), eq(s.recordingSteps.kind, kind)));
    if (total >= (kind === "screen" ? MAX_SCREENS : MAX_NOTES)) throw new UserError("This recording is full. Finish it to make the recipe.");
    if ("image" in step && (step.image.length > MAX_IMAGE || step.image[0] !== 0xff || step.image[1] !== 0xd8)) throw new UserError("This screen couldn't be saved.");
    const [row] = await tx.insert(s.recordingSteps).values({ recordingId: id, kind, ..."image" in step ? { image: seal(user.workspaceId, step.image) } : { note: seal(user.workspaceId, step.note) } }).returning({ id: s.recordingSteps.id });
    return row.id;
  });
}

export async function removeStep(user: CurrentUser, id: string, stepId: string) {
  const [recording] = await db.select({ id: s.recordings.id }).from(s.recordings).where(mine(user, id));
  const gone = recording ? await db.delete(s.recordingSteps).where(and(eq(s.recordingSteps.id, stepId), eq(s.recordingSteps.recordingId, id))).returning({ id: s.recordingSteps.id }) : [];
  if (!gone.length) throw new UserError("This is no longer available.");
  return "Step removed.";
}

/** Makes the recipe, then deletes the screens. */
export async function finishRecording(user: CurrentUser, id: string) {
  requireLead(user);
  const [recording] = await db.select().from(s.recordings).where(mine(user, id));
  if (!recording) throw new UserError("This is no longer available.");
  if (recording.draft) return;
  const steps = await db.select({ note: s.recordingSteps.note, image: s.recordingSteps.image }).from(s.recordingSteps)
    .where(eq(s.recordingSteps.recordingId, id)).orderBy(asc(s.recordingSteps.createdAt), sql`${s.recordingSteps}.rowid`);
  if (!steps.length) throw new UserError("Nothing is recorded yet. Share your screen or add a note.");
  const draft = await learnRecipe(recording.name, steps.map((step) => ({ note: step.note ?? "", image: step.image })));
  await db.transaction(async (tx) => {
    await tx.update(s.recordings).set({ draft: seal(user.workspaceId, draft) }).where(eq(s.recordings.id, id));
    await tx.delete(s.recordingSteps).where(eq(s.recordingSteps.recordingId, id));
  });
}

export async function deleteRecording(user: CurrentUser, id: string) {
  const gone = await db.delete(s.recordings).where(mine(user, id)).returning({ id: s.recordings.id });
  if (!gone.length) throw new UserError("This is no longer available.");
  return "Recording deleted.";
}
