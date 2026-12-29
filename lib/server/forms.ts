import "server-only";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { seal } from "@/db/sealed";
import * as s from "@/db/schema";
import { env } from "./env";
import { UserError } from "./errors";
import { limit } from "./rate-limit";
import { keyedHash, type CurrentUser } from "./session";
import { record, requireLead } from "./work";

export const MAX_PHOTOS = 3;
export const MAX_PHOTO = 1_400_000;

export async function getForm(user: CurrentUser) {
  const [form] = await db.select().from(s.forms).where(eq(s.forms.workspaceId, user.workspaceId));
  return form ? { ...form, url: `${env.APP_URL}/form/${form.slug}` } : null;
}

const slugOf = (name: string) => {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return [base, randomBytes(5).toString("hex")].filter(Boolean).join("-");
};

export async function saveForm(user: CurrentUser, input: { title: string; intro: string; open: boolean }) {
  requireLead(user);
  const { workspaceId } = user;
  await db.transaction(async (tx) => {
    await tx.insert(s.forms)
      .values({ workspaceId, slug: slugOf(user.workspaceName), ...input, stopWords: seal<string[]>(workspaceId, []), stopRule: seal(workspaceId, "") })
      .onConflictDoUpdate({ target: s.forms.workspaceId, set: input });
    await record(tx, user, input.open ? "form.open" : "form.close", workspaceId);
  });
  return input.open ? "Form saved. Anyone with the link can use it." : "Form saved. It is closed.";
}

/** When Asbuilt must leave a request to people. */
export async function saveStop(user: CurrentUser, input: { stopTeamId: string; stopWords: string[]; stopRule: string }) {
  requireLead(user);
  const { workspaceId } = user;
  return db.transaction(async (tx) => {
    const [team] = await tx.select({ id: s.teams.id }).from(s.teams).where(and(eq(s.teams.id, input.stopTeamId), eq(s.teams.workspaceId, workspaceId)));
    if (!team) throw new UserError("Choose the team that takes these requests.");
    const [form] = await tx.update(s.forms).set({ stopTeamId: team.id, stopWords: seal(workspaceId, input.stopWords), stopRule: seal(workspaceId, input.stopRule) })
      .where(eq(s.forms.workspaceId, workspaceId)).returning({ id: s.forms.workspaceId });
    if (!form) throw new UserError("Set up the form first.");
    await record(tx, user, "stop.save", workspaceId);
    return "Safety stop saved.";
  });
}

/** Stops everything Asbuilt does alone, at once. */
export async function pause(user: CurrentUser, paused: boolean) {
  const { workspaceId } = user;
  // Anyone may stop it. Only a lead may start it again.
  if (!paused) requireLead(user);
  const [form] = await db.update(s.forms).set({ paused }).where(eq(s.forms.workspaceId, workspaceId)).returning({ id: s.forms.workspaceId });
  if (!form) throw new UserError("Set up the form first.");
  await record(db, user, paused ? "automatic.pause" : "automatic.resume", workspaceId);
  return paused ? "Asbuilt no longer answers anything alone." : "Asbuilt can answer alone again, where a lead has allowed it.";
}

export async function getPublicForm(slug: string) {
  if (!/^[a-z0-9-]{10,60}$/.test(slug)) return null;
  const [form] = await db.select({ workspaceId: s.forms.workspaceId, company: s.workspaces.name, title: s.forms.title, intro: s.forms.intro, open: s.forms.open })
    .from(s.forms).innerJoin(s.workspaces, eq(s.workspaces.id, s.forms.workspaceId)).where(eq(s.forms.slug, slug));
  return form ?? null;
}

// The customer's private page. The link itself is the key, so nothing about it is stored.

const mark = (requestId: string) => keyedHash(`follow:${requestId}`);
export const followUrl = (requestId: string) => `${env.APP_URL}/follow/${requestId.replaceAll("-", "")}${mark(requestId)}`;
export function followed(token: string) {
  const [, hex, given] = /^([0-9a-f]{32})([\w-]{43})$/.exec(token) ?? [];
  if (!hex) return null;
  const id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  // Both sides are hashed again, so the time this takes says nothing about how close a guess was.
  return keyedHash(mark(id)) === keyedHash(given) ? id : null;
}

export type Submission = { contact: s.Contact; subject: string; message: string; photos: Buffer[] };

export async function submit(slug: string, input: Submission) {
  const form = await getPublicForm(slug);
  if (!form?.open) throw new UserError("This form is closed.");
  await limit(`form:${form.workspaceId}`, 60, 3600);
  await limit(`form-email:${keyedHash(input.contact.email)}`, 10, 3600);
  // Only JPEG. The page converts photos first, which also removes the place they were taken.
  if (input.photos.length > MAX_PHOTOS || input.photos.some((photo) => photo.length > MAX_PHOTO || photo[0] !== 0xff || photo[1] !== 0xd8 || photo[2] !== 0xff)) throw new UserError("A photo couldn't be read. Choose another one.");
  const { workspaceId } = form;
  return db.transaction(async (tx) => {
    const [{ number }] = await tx.update(s.forms).set({ lastNumber: sql`${s.forms.lastNumber} + 1` }).where(eq(s.forms.workspaceId, workspaceId)).returning({ number: s.forms.lastNumber });
    const [request] = await tx.insert(s.requests)
      .values({ workspaceId, number, contact: seal(workspaceId, input.contact), subject: seal(workspaceId, input.subject) }).returning({ id: s.requests.id });
    await tx.insert(s.requestEvents).values({ workspaceId, requestId: request.id, kind: "message", text: seal(workspaceId, input.message) });
    // One at a time, so no single message to the database is large.
    for (const [index, photo] of input.photos.entries()) {
      await tx.insert(s.requestFiles).values({ workspaceId, requestId: request.id, name: seal(workspaceId, `Photo ${index + 1}`), type: "image/jpeg", content: seal(workspaceId, photo) });
    }
    return request.id;
  });
}

/** What the customer may see: their own words, the answers, and nothing said inside the company. */
export async function getFollowed(token: string) {
  const id = followed(token);
  if (!id) return null;
  const [request] = await db.select({ id: s.requests.id, workspaceId: s.requests.workspaceId, number: s.requests.number, status: s.requests.status, stopped: s.requests.stopped, subject: s.requests.subject, company: s.workspaces.name, createdAt: s.requests.createdAt })
    .from(s.requests).innerJoin(s.workspaces, eq(s.workspaces.id, s.requests.workspaceId)).where(eq(s.requests.id, id));
  if (!request) return null;
  const events = await db.select({ id: s.requestEvents.id, kind: s.requestEvents.kind, text: s.requestEvents.text, createdAt: s.requestEvents.createdAt, byPerson: s.requestEvents.userId })
    .from(s.requestEvents).where(eq(s.requestEvents.requestId, id)).orderBy(s.requestEvents.position);
  return {
    ...request,
    messages: events.filter((event) => event.kind === "message" || event.kind === "reply").map(({ id, kind, text, createdAt, byPerson }) => ({ id, text, createdAt, answer: kind === "reply", automatic: kind === "reply" && !byPerson })),
  };
}

/** The customer writes again. The request opens again and is always read by a person from here on. */
export async function writeAgain(token: string, message: string) {
  const id = followed(token);
  if (!id) throw new UserError("This link no longer works.");
  await limit(`follow:${id}`, 10, 3600);
  await db.transaction(async (tx) => {
    const [request] = await tx.select().from(s.requests).where(eq(s.requests.id, id));
    if (!request) throw new UserError("This link no longer works.");
    await tx.insert(s.requestEvents).values({ workspaceId: request.workspaceId, requestId: id, kind: "message", text: seal(request.workspaceId, message) });
    await tx.update(s.requests).set({ status: "open", sorting: "waiting", updatedAt: new Date() }).where(eq(s.requests.id, id));
  });
  return id;
}
