import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, lt, max, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { seal } from "@/db/sealed";
import * as s from "@/db/schema";
import { nextStep, pathOf, sameText, stopWord } from "@/lib/engine/routine";
import { finish } from "@/lib/engine/work";
import { env } from "./env";
import { UserError } from "./errors";
import { followUrl } from "./forms";
import { sendMail } from "./mail";
import { getJob, isId, matches, PAGE_SIZE, SEARCHED } from "./queries";
import { judge, sort } from "./request-reader";
import type { CurrentUser } from "./session";
import { teamsOf } from "./teams";
import { createJob, needsLook, signOff } from "./work";

const gone = () => new UserError("This is no longer available.");
type Kind = (typeof s.requestEvent)[number];

/** Every step is written down in order, by whom and why. Nothing here is ever changed or removed. */
async function log(tx: Tx, request: { id: string; workspaceId: string }, kind: Kind, text: string, by: { userId?: string; teamId?: string | null } = {}) {
  await tx.insert(s.requestEvents).values({ workspaceId: request.workspaceId, requestId: request.id, kind, text: seal(request.workspaceId, text), ...by });
}

async function lock(tx: Tx, workspaceId: string, id: string) {
  const [request] = await tx.select().from(s.requests).where(and(eq(s.requests.id, id), eq(s.requests.workspaceId, workspaceId)));
  if (!request) throw gone();
  return request;
}
async function lockOpen(tx: Tx, user: CurrentUser, id: string) {
  const request = await lock(tx, user.workspaceId, id);
  if (request.status !== "open") throw new UserError("This request is already answered.");
  return request;
}
const touch = (tx: Tx, id: string, values: Partial<typeof s.requests.$inferInsert> = {}) => tx.update(s.requests).set({ ...values, updatedAt: new Date() }).where(eq(s.requests.id, id));

const eventsOf = (requestId: string) => db.select().from(s.requestEvents).where(eq(s.requestEvents.requestId, requestId)).orderBy(asc(s.requestEvents.position));

/** What a recipe reads from: the customer's own words, and what their photos show. */
export function asSource(request: { contact: s.Contact; subject: string; details: s.Sorted | null }, message: string) {
  const { contact, subject, details } = request;
  return [
    `From: ${contact.name}`, contact.company ? `Company: ${contact.company}` : null, `Subject: ${subject}`, "", message,
    details?.photo ? `\nWhat the photos show, described by Gemini: ${details.photo}` : null,
  ].filter((line): line is string => line === "" || !!line).join("\n");
}

// Reading a new request

/** Longer than two tries at reading a request can take. */
const STUCK = 60_000;
/** Finds requests whose reading was cut off, for example by a restart. Without a workspace it looks everywhere. */
export async function stuck(workspaceId?: string) {
  const here = workspaceId ? eq(s.requests.workspaceId, workspaceId) : undefined;
  await db.update(s.requests).set({ sorting: "waiting" }).where(and(here, eq(s.requests.sorting, "working"), lt(s.requests.updatedAt, new Date(Date.now() - STUCK))));
  const rows = await db.select({ id: s.requests.id }).from(s.requests)
    .where(and(here, eq(s.requests.sorting, "waiting"), lt(s.requests.updatedAt, new Date(Date.now() - 20_000)))).orderBy(asc(s.requests.updatedAt)).limit(10);
  return rows.map((row) => row.id);
}
/** Runs in the background, so a request cut off at night doesn't wait for someone to open the app. */
export async function recover() {
  // Ten at a time until none are left. The cap only guards against looping forever.
  for (let round = 0; round < 100; round += 1) {
    const ids = await stuck();
    if (!ids.length) return;
    await Promise.all(ids.map(handle));
  }
}

/** Reads one new message. Whatever goes wrong, the request stays in the inbox for a person. */
export async function handle(id: string) {
  // Only one reader can claim a request.
  const [request] = await db.update(s.requests).set({ sorting: "working", updatedAt: new Date() }).where(and(eq(s.requests.id, id), eq(s.requests.sorting, "waiting"))).returning();
  if (!request) return;
  try {
    await read(request);
  } catch (error) {
    if (!(error instanceof UserError)) console.error("Reading a request failed", error instanceof Error ? error.name : "unknown");
    const unread = await db.transaction(async (tx) => {
      const now = await lock(tx, request.workspaceId, id);
      if (now.sorting !== "working") return false;
      await log(tx, request, "failed", "Asbuilt couldn't read this request. A person should take it from here.");
      await touch(tx, id, { sorting: "failed" });
      return true;
    });
    // Nobody knows yet whether it is dangerous, so a person has to look.
    if (unread) {
      const [form] = await db.select({ team: s.forms.stopTeamId }).from(s.forms).where(eq(s.forms.workspaceId, request.workspaceId));
      await alertTeam(request, null, form?.team ?? null);
    }
  }
}

async function read(request: typeof s.requests.$inferSelect) {
  const { id, workspaceId } = request;
  const [[form], teams, routines, events, photos] = await Promise.all([
    db.select().from(s.forms).where(eq(s.forms.workspaceId, workspaceId)),
    teamsOf(workspaceId),
    db.select().from(s.routines).where(and(eq(s.routines.workspaceId, workspaceId), inArray(s.routines.status, ["watching", "automatic"]))),
    eventsOf(id),
    db.select({ content: s.requestFiles.content }).from(s.requestFiles).where(eq(s.requestFiles.requestId, id)),
  ]);
  const messages = events.filter((event) => event.kind === "message");
  const latest = messages.at(-1)!.text;
  // Someone is already dealing with it, so only the safety check runs again.
  const again = messages.length > 1;
  // The company's own words are checked first, in code, so they work even when Gemini doesn't.
  const known = stopWord(form.stopWords, `${request.subject} ${latest}`);
  const found = known ? { summary: "", photo: "", danger: true, danger_reason: "", urgent: true, routine: "", team: "", why: "" } : await sort({
    subject: request.subject, message: messages.map((event) => event.text).join("\n\n"), photos: again ? [] : photos.map((photo) => photo.content),
    teams, routines, stopRule: form.stopRule,
  });
  const word = known ?? stopWord(form.stopWords, found.photo);
  const stop = word ? `It mentions “${word}”, which always goes to a person.` : found.danger ? found.danger_reason || "It could be dangerous." : "";
  const details: s.Sorted = { summary: found.summary, urgent: found.urgent || !!stop, stop: stop || request.details?.stop || "", photo: again ? request.details?.photo ?? "" : found.photo };
  const routine = stop || again || request.stopped ? undefined : routines.find((row) => row.name === found.routine);
  const suggested = teams.find((team) => team.name === found.team);
  const teamId = stop ? form.stopTeamId ?? suggested?.id ?? null : again ? request.teamId : routine?.route[0]?.teamId ?? suggested?.id ?? null;

  const current = await db.transaction(async (tx) => {
    const now = await lock(tx, workspaceId, id);
    if (now.sorting !== "working") return null;
    if (stop) await log(tx, now, "stopped", stop, { teamId });
    else if (!again && !now.teamId) await log(tx, now, "sorted", routine ? `Looks like ${routine.name}.` : found.why, { teamId });
    // A person who was faster than Asbuilt keeps their choice.
    const keep = !stop && now.teamId;
    await touch(tx, id, {
      sorting: "done", details: seal(workspaceId, details), stopped: now.stopped || !!stop, routineId: again ? now.routineId : routine?.id ?? null,
      teamId: keep || teamId, ...(stop && { ownerId: null }),
    });
    return { ...now, details, teamId: keep || teamId };
  });
  if (!current) return;
  if (stop) return alertTeam(current, stop, teamId);
  if (routine?.recipeId) await prepareWith(current, routine, form, latest);
}

/** A safety stop can't wait for someone to open the app. Without a reason, the request couldn't be read at all. */
async function alertTeam(request: { id: string; workspaceId: string; number: number }, reason: string | null, teamId: string | null) {
  const inTeam = teamId ? await db.select({ email: s.users.email }).from(s.teamMembers).innerJoin(s.users, eq(s.users.id, s.teamMembers.userId)).where(and(eq(s.teamMembers.teamId, teamId), isNotNull(s.users.email))) : [];
  const people = inTeam.length ? inTeam : await db.select({ email: s.users.email }).from(s.users).where(and(eq(s.users.workspaceId, request.workspaceId), eq(s.users.role, "lead"), isNotNull(s.users.email)));
  const sent = await Promise.allSettled(people.slice(0, 20).map(({ email }) => sendMail({
    to: email!, subject: reason ? `Needs a person now: REQ-${request.number}` : `Not checked for danger: REQ-${request.number}`,
    text: `${reason ? `Asbuilt stopped on a request and hasn't answered it.\n\nWhy: ${reason}` : "Asbuilt couldn't read a new request, so nobody knows yet whether it is dangerous. Read it yourself."}\n\nOpen it: ${env.APP_URL}/requests/${request.id}`,
  })));
  const reached = sent.filter((row) => row.status === "fulfilled").length;
  await db.transaction(async (tx) => {
    await log(tx, request, reached ? "note" : "failed", reached ? `Alerted ${reached === 1 ? "1 person" : `${reached} people`} by email.` : "The alert email couldn't be sent. Tell the team yourself.");
    await touch(tx, request.id);
  });
}

type Routine = typeof s.routines.$inferSelect;
type Form = typeof s.forms.$inferSelect;
type Current = typeof s.requests.$inferSelect;

/** Turns the request into work with a recipe. The first source that isn't saved in the recipe is the request itself. */
async function makeJob(request: Pick<Current, "workspaceId" | "number" | "contact" | "subject" | "details">, recipeId: string, message: string) {
  const [live] = await db.select({ recipe: s.recipeVersions.recipe }).from(s.recipeVersions)
    .where(and(eq(s.recipeVersions.recipeId, recipeId), eq(s.recipeVersions.workspaceId, request.workspaceId), eq(s.recipeVersions.status, "live")));
  if (!live) throw gone();
  const source = live.recipe.sources.find((row) => !row.text) ?? live.recipe.sources[0];
  return createJob({ workspaceId: request.workspaceId }, {
    recipeId, title: request.subject, client: request.contact.company || request.contact.name,
    sources: [{ source: source.key, origin: `Request REQ-${request.number}`, text: asSource(request, message) }],
  });
}

async function answerOf(workspaceId: string, jobId: string) {
  const job = await getJob({ workspaceId } as CurrentUser, jobId);
  if (!job) return null;
  const { recipe, values, readings, fixes } = job.draft;
  const missing = recipe.fields.filter((field) => !values[field.key]).map((field) => field.label);
  return { job, text: finish(recipe, values).trim(), missing, look: needsLook(recipe, readings, fixes), corrected: [...new Set(job.corrections.map((row) => recipe.fields.find((field) => field.key === row.field)?.label ?? row.field))] };
}

async function prepareWith(request: Current, routine: Routine, form: Form, message: string) {
  let jobId: string;
  try {
    jobId = await makeJob(request, routine.recipeId!, message);
  } catch (error) {
    if (!(error instanceof UserError)) console.error("Preparing an answer failed", error instanceof Error ? error.name : "unknown");
    await db.transaction(async (tx) => { await log(tx, request, "failed", "Asbuilt couldn't prepare an answer."); await touch(tx, request.id); });
    return;
  }
  await db.transaction(async (tx) => {
    const now = await lock(tx, request.workspaceId, request.id);
    await log(tx, now, "prepared", "Prepared an answer to check.");
    await touch(tx, now.id, now.jobId ? {} : { jobId });
  });
  if (routine.status !== "automatic" || form.paused) return;
  const hold = await whyHold(request, routine, form, jobId, message);
  if (hold) {
    await db.transaction(async (tx) => { await log(tx, request, "held", hold); await touch(tx, request.id); });
    return;
  }
  await answerAlone(request, routine.id, jobId);
}

/** Everything that must be true before Asbuilt may answer alone. The first thing that isn't is the reason it waits. */
async function whyHold(request: Current, routine: Routine, form: Form, jobId: string, message: string) {
  const answer = await answerOf(request.workspaceId, jobId);
  if (!answer?.text) return "There is no answer to send.";
  if (answer.missing.length) return `Asbuilt couldn't find ${answer.missing.join(", ")}.`;
  if (answer.look) return "Two sources disagree, so a person should choose.";
  const teams = new Set((await teamsOf(request.workspaceId)).map((team) => team.id));
  if (!routine.route.length || routine.route.some((step) => !teams.has(step.teamId))) return "A team in this routine no longer exists.";
  if (!form.stopTeamId) return "No team is set to take dangerous requests.";
  // A second, separate look by the stronger model. It sees the request and the answer, not how the answer was made.
  const second = await judge({ request: asSource(request, message), answer: answer.text, guide: routine.guide, stopRule: form.stopRule }).catch(() => null);
  if (!second) return "The second check couldn't finish.";
  return second.safe_to_send ? null : `The second check found a problem. ${second.problem}`.trim();
}

/** Does what the people always did, in the same order, and signs nothing in a person's name. */
async function answerAlone(request: Current, routineId: string, jobId: string) {
  const answer = (await answerOf(request.workspaceId, jobId))!;
  const sent = await db.transaction(async (tx) => {
    const now = await lock(tx, request.workspaceId, request.id);
    // Permission is read again here, so a pause or a change of mind a moment ago still counts.
    const [routine] = await tx.select().from(s.routines).where(eq(s.routines.id, routineId));
    const [form] = await tx.select({ paused: s.forms.paused }).from(s.forms).where(eq(s.forms.workspaceId, request.workspaceId));
    const untouched = now.status === "open" && now.sorting === "done" && !now.stopped && !now.ownerId && now.teamId === request.teamId && now.jobId === jobId;
    if (!untouched || routine?.status !== "automatic" || form.paused) return false;
    for (const step of routine.route.slice(1)) await log(tx, now, "handoff", step.why, { teamId: step.teamId });
    await log(tx, now, "reply", answer.text);
    await touch(tx, now.id, { status: "answered", answeredBy: "asbuilt", teamId: routine.route.at(-1)!.teamId });
    await tx.update(s.jobs).set({ status: "signed_off" }).where(eq(s.jobs.id, jobId));
    await tx.insert(s.workEvents).values({ workspaceId: now.workspaceId, jobId, text: seal(now.workspaceId, "Sent the work without a person") });
    await tx.insert(s.routineRuns).values({ requestId: now.id, workspaceId: now.workspaceId, routineId, matched: true, automatic: true, actual: seal(now.workspaceId, routine.route), differences: seal<string[]>(now.workspaceId, []) }).onConflictDoNothing();
    return true;
  });
  if (sent) await mailAnswer(request, answer.text);
}

/** The answer is already on the customer's page, so a failed email never loses it. */
async function mailAnswer(request: Pick<Current, "id" | "workspaceId" | "contact" | "number">, text: string) {
  const [{ name }] = await db.select({ name: s.workspaces.name }).from(s.workspaces).where(eq(s.workspaces.id, request.workspaceId));
  try {
    await sendMail({ to: request.contact.email, subject: `Your request to ${name} (REQ-${request.number})`, text: `${text}\n\nRead this online or write back: ${followUrl(request.id)}` });
    return true;
  } catch {
    await db.transaction(async (tx) => { await log(tx, request, "failed", "The email couldn't be sent. The answer is on the customer's page."); await touch(tx, request.id); });
    return false;
  }
}

/** Tells the customer it arrived. It repeats nothing they typed, so the form can't be used to send messages to others. */
export async function acknowledge(id: string) {
  const [row] = await db.select({ contact: s.requests.contact, number: s.requests.number, company: s.workspaces.name })
    .from(s.requests).innerJoin(s.workspaces, eq(s.workspaces.id, s.requests.workspaceId)).where(eq(s.requests.id, id));
  if (row) await sendMail({ to: row.contact.email, subject: `${row.company} has your request (REQ-${row.number})`, text: `${row.company} has your request.\n\nFollow it or add something: ${followUrl(id)}\n\nIf you didn't write to ${row.company}, ignore this email.` }).catch(() => {});
}

// What people do

export const TOOK = "Took the request.";
export async function take(user: CurrentUser, id: string) {
  return db.transaction(async (tx) => {
    const request = await lockOpen(tx, user, id);
    if (request.ownerId === user.id) throw new UserError("You already have this request.");
    await log(tx, request, "note", TOOK, { userId: user.id });
    await touch(tx, id, { ownerId: user.id });
    return "You have this request.";
  });
}

export async function pass(user: CurrentUser, input: { requestId: string; teamId: string; why: string; wrong: boolean }) {
  return db.transaction(async (tx) => {
    const request = await lockOpen(tx, user, input.requestId);
    const [team] = await tx.select().from(s.teams).where(and(eq(s.teams.id, input.teamId), eq(s.teams.workspaceId, user.workspaceId)));
    if (!team) throw gone();
    if (request.teamId === team.id) throw new UserError(`${team.name} already has this request.`);
    await log(tx, request, input.wrong || !request.teamId ? "assigned" : "handoff", input.why, { userId: user.id, teamId: team.id });
    await touch(tx, request.id, { teamId: team.id, ownerId: null });
    return `Passed to ${team.name}.`;
  });
}

export async function note(user: CurrentUser, input: { requestId: string; note: string }) {
  return db.transaction(async (tx) => {
    const request = await lock(tx, user.workspaceId, input.requestId);
    await log(tx, request, "note", input.note, { userId: user.id, teamId: request.teamId });
    await touch(tx, request.id);
    return "Note added.";
  });
}

export async function readAgain(user: CurrentUser, id: string) {
  await db.transaction(async (tx) => {
    const request = await lockOpen(tx, user, id);
    if (request.sorting !== "failed") throw new UserError("Asbuilt has already read this request.");
    await touch(tx, id, { sorting: "waiting" });
  });
  return "Asbuilt is reading it again.";
}

export async function prepareAnswer(user: CurrentUser, input: { requestId: string; recipeId: string }) {
  const [request] = await db.select().from(s.requests).where(and(eq(s.requests.id, input.requestId), eq(s.requests.workspaceId, user.workspaceId)));
  if (!request) throw gone();
  if (request.jobId) throw new UserError("An answer is already prepared.");
  const events = await eventsOf(request.id);
  const jobId = await makeJob(request, input.recipeId, events.filter((event) => event.kind === "message").map((event) => event.text).join("\n\n"));
  return db.transaction(async (tx) => {
    const now = await lockOpen(tx, user, request.id);
    if (now.jobId) throw new UserError("An answer is already prepared.");
    await log(tx, now, "prepared", "Prepared an answer to check.", { userId: user.id });
    await touch(tx, now.id, { jobId });
    return "Answer prepared. Check it before you send it.";
  });
}

/** Sends a person's answer. The first answer is what Asbuilt learns from, so `first` says whether to look at it. */
export async function reply(user: CurrentUser, input: { requestId: string; answer: string }) {
  const done = await db.transaction(async (tx) => {
    const request = await lockOpen(tx, user, input.requestId);
    if (request.sorting === "waiting" || request.sorting === "working") throw new UserError("Asbuilt is still reading this request. Wait a few seconds.");
    const first = request.answeredBy === null;
    await log(tx, request, "reply", input.answer, { userId: user.id, teamId: request.teamId });
    await touch(tx, request.id, { status: "answered", answeredBy: request.answeredBy ?? "person", ownerId: request.ownerId ?? user.id });
    const prepared = request.jobId ? await answerOf(user.workspaceId, request.jobId) : null;
    if (first && prepared?.job.status === "review") {
      if (!prepared.missing.length && sameText(prepared.text, input.answer)) await signOff(user, { jobId: prepared.job.id, draftId: prepared.job.draft.id }, tx);
      else {
        // The person wrote something else, so these values were never approved and must not teach anything.
        await tx.update(s.jobs).set({ status: "signed_off" }).where(eq(s.jobs.id, prepared.job.id));
        await tx.insert(s.workEvents).values({ workspaceId: user.workspaceId, jobId: prepared.job.id, userId: user.id, text: seal(user.workspaceId, "Closed. The answer was written by hand.") });
      }
    }
    return { request, first };
  });
  const mailed = await mailAnswer(done.request, input.answer);
  return { first: done.first && !done.request.stopped, message: mailed ? "Answer sent." : "Answer saved on the customer's page. The email couldn't be sent." };
}

/** One wrong answer ends the permission. The routine has to earn it again from the start. */
export async function markWrong(user: CurrentUser, input: { requestId: string; why: string }) {
  return db.transaction(async (tx) => {
    const request = await lock(tx, user.workspaceId, input.requestId);
    if (request.answeredBy !== "asbuilt") throw new UserError("A person answered this one.");
    if (request.status !== "answered") throw new UserError("This request is already open again.");
    await log(tx, request, "wrong", input.why, { userId: user.id });
    await touch(tx, request.id, { status: "open", stopped: true, ownerId: user.id });
    if (request.routineId) await tx.update(s.routines).set({ status: "watching", countFrom: new Date(), permittedBy: null }).where(eq(s.routines.id, request.routineId));
    await tx.insert(s.auditLog).values({ workspaceId: user.workspaceId, userId: user.id, action: "routine.wrong", targetId: request.routineId ?? request.id });
    return "The request is open again, and Asbuilt can no longer answer these alone.";
  });
}

// Pages

export type RequestFilter = { status: "open" | "answered"; team?: string; search?: string; page: number };

export async function listRequests(user: CurrentUser, filter: RequestFilter) {
  const where = and(eq(s.requests.workspaceId, user.workspaceId), eq(s.requests.status, filter.status), filter.team ? eq(s.teams.name, filter.team) : undefined);
  const query = db.select({
    id: s.requests.id, number: s.requests.number, subject: s.requests.subject, contact: s.requests.contact, details: s.requests.details, sorting: s.requests.sorting,
    stopped: s.requests.stopped, team: s.teams.name, owner: s.users.name, answeredBy: s.requests.answeredBy, createdAt: s.requests.createdAt, updatedAt: s.requests.updatedAt,
  }).from(s.requests).leftJoin(s.teams, eq(s.teams.id, s.requests.teamId)).leftJoin(s.users, eq(s.users.id, s.requests.ownerId)).where(where)
    // What Asbuilt stopped on comes first while it is open.
    .orderBy(...(filter.status === "open" ? [desc(s.requests.stopped)] : []), desc(s.requests.createdAt), s.requests.id);
  const from = (filter.page - 1) * PAGE_SIZE;
  const { search } = filter;
  if (search) {
    const found = (await query.limit(SEARCHED)).filter((row) => matches(search, row.subject, `REQ-${row.number}`, row.contact.name, row.contact.company, row.contact.email));
    return { rows: found.slice(from, from + PAGE_SIZE), total: found.length };
  }
  const [rows, [{ total }]] = await Promise.all([
    query.limit(PAGE_SIZE).offset(from),
    db.select({ total: count() }).from(s.requests).leftJoin(s.teams, eq(s.teams.id, s.requests.teamId)).where(where),
  ]);
  return { rows, total };
}

export async function getRequest(user: CurrentUser, id: string) {
  if (!isId(id)) return null;
  const [request] = await db.select().from(s.requests).where(and(eq(s.requests.id, id), eq(s.requests.workspaceId, user.workspaceId)));
  if (!request) return null;
  const [events, files, teams, [routine], [owner], prepared, [run]] = await Promise.all([
    db.select({ id: s.requestEvents.id, kind: s.requestEvents.kind, text: s.requestEvents.text, by: s.users.name, teamId: s.requestEvents.teamId, createdAt: s.requestEvents.createdAt })
      .from(s.requestEvents).leftJoin(s.users, eq(s.users.id, s.requestEvents.userId)).where(eq(s.requestEvents.requestId, id)).orderBy(asc(s.requestEvents.position)),
    db.select({ id: s.requestFiles.id, name: s.requestFiles.name }).from(s.requestFiles).where(eq(s.requestFiles.requestId, id)).orderBy(asc(s.requestFiles.createdAt)),
    teamsOf(user.workspaceId),
    request.routineId ? db.select({ id: s.routines.id, name: s.routines.name, route: s.routines.route, status: s.routines.status }).from(s.routines).where(eq(s.routines.id, request.routineId)) : [],
    request.ownerId ? db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(eq(s.users.id, request.ownerId)) : [],
    request.jobId ? answerOf(user.workspaceId, request.jobId) : null,
    db.select({ matched: s.routineRuns.matched, automatic: s.routineRuns.automatic, differences: s.routineRuns.differences }).from(s.routineRuns).where(eq(s.routineRuns.requestId, id)),
  ]);
  const team = (teamId: string | null) => teams.find((row) => row.id === teamId)?.name ?? null;
  const next = routine && request.status === "open" && !request.stopped ? nextStep(routine.route, pathOf(events)) : null;
  return {
    ...request, routine: routine ?? null, owner: owner ?? null, files, teams, run: run ?? null, team: team(request.teamId), next: next && teams.some((row) => row.id === next.teamId) ? { ...next, team: team(next.teamId)! } : null,
    prepared: prepared && { jobId: prepared.job.id, reference: prepared.job.reference, recipe: prepared.job.recipe.name, text: prepared.text, missing: prepared.missing, look: prepared.look, open: prepared.job.status === "review" },
    events: events.map((event) => ({ ...event, team: team(event.teamId) })),
  };
}

export async function getPhoto(user: CurrentUser, requestId: string, fileId: string) {
  if (!isId(requestId) || !isId(fileId)) return null;
  const [file] = await db.select({ type: s.requestFiles.type, content: s.requestFiles.content }).from(s.requestFiles)
    .where(and(eq(s.requestFiles.id, fileId), eq(s.requestFiles.requestId, requestId), eq(s.requestFiles.workspaceId, user.workspaceId)));
  return file ?? null;
}

/** Changes whenever anything in the inbox does, so open pages know when to load again. */
export async function pulse(user: CurrentUser) {
  const [row] = await db.select({ total: count(), last: max(s.requests.updatedAt), routines: sql<string>`(select count(*) from ${s.routines} where ${s.routines.workspaceId} = ${user.workspaceId})` })
    .from(s.requests).where(eq(s.requests.workspaceId, user.workspaceId));
  return `${row.total}.${row.last?.getTime() ?? 0}.${row.routines}`;
}
export async function openCount(user: CurrentUser) {
  const [{ total }] = await db.select({ total: count() }).from(s.requests).where(and(eq(s.requests.workspaceId, user.workspaceId), eq(s.requests.status, "open")));
  return total;
}
