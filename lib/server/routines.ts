import "server-only";
import { and, asc, count, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { db, type Tx } from "@/db";
import { seal } from "@/db/sealed";
import * as s from "@/db/schema";
import { differences, inARow, pathOf } from "@/lib/engine/routine";
import { finish } from "@/lib/engine/work";
import { UserError } from "./errors";
import { getJob, isId } from "./queries";
import { asSource, TOOK } from "./requests";
import { learnRoutine, withWhy } from "./request-reader";
import type { CurrentUser } from "./session";
import { teamsOf } from "./teams";
import { record, requireLead, saveRecipe } from "./work";

export const NEEDED = [3, 5, 10, 20] as const;
const MAX_ROUTINES = 50;
const gone = () => new UserError("This is no longer available.");

/** Runs after people answer a request. It compares them with the routine, or learns a new one. */
export async function observe(user: CurrentUser, requestId: string) {
  const { workspaceId } = user;
  const [request] = await db.select().from(s.requests).where(and(eq(s.requests.id, requestId), eq(s.requests.workspaceId, workspaceId)));
  if (!request || request.stopped) return;
  const [events, teams, job, routines] = await Promise.all([
    db.select().from(s.requestEvents).where(eq(s.requestEvents.requestId, requestId)).orderBy(asc(s.requestEvents.position)),
    teamsOf(workspaceId),
    request.jobId ? getJob(user, request.jobId) : null,
    db.select().from(s.routines).where(eq(s.routines.workspaceId, workspaceId)),
  ]);
  const first = events.findIndex((event) => event.kind === "reply");
  const before = events.slice(0, first);
  const sent = events[first]?.text;
  const actual = pathOf(before);
  if (!sent || !actual.length) return;
  const team = (id: string | null) => teams.find((row) => row.id === id)?.name ?? "a deleted team";

  const routine = routines.find((row) => row.id === request.routineId);
  if (routine) {
    const recipe = job?.draft.recipe;
    const corrected = [...new Set((job?.corrections ?? []).map((row) => recipe?.fields.find((field) => field.key === row.field)?.label ?? row.field))];
    const found = differences({ route: routine.route, actual, team, corrected, prepared: job ? finish(job.draft.recipe, job.draft.values) : null, sent });
    await db.insert(s.routineRuns).values({
      requestId, workspaceId, routineId: routine.id, matched: !found.length, automatic: false, actual: seal(workspaceId, actual), differences: seal(workspaceId, found),
    }).onConflictDoNothing();
    // Tells open pages that there is something new to show.
    await db.update(s.requests).set({ updatedAt: new Date() }).where(eq(s.requests.id, requestId));
    return;
  }

  if (routines.length >= MAX_ROUTINES) return;
  let at: string | null = null;
  const notes = before.flatMap((event) => {
    // A hand-off note is written by the team that passes the request on.
    const from = event.kind === "note" ? event.teamId : at;
    at = event.teamId ?? at;
    return event.userId && event.kind !== "prepared" && event.text !== TOOK ? [{ team: team(from), text: event.text }] : [];
  });
  const learned = await learnRoutine({
    source: asSource(request, before.filter((event) => event.kind === "message").map((event) => event.text).join("\n\n")),
    path: actual.map((step) => ({ team: team(step.teamId), why: step.why })), notes, sent,
    known: routines.map(({ name, guide }) => ({ name, guide })), withRecipe: !job,
  });
  if (!learned) return;
  await db.transaction(async (tx) => {

    const [same] = await tx.select({ id: s.routines.id }).from(s.routines).where(and(eq(s.routines.workspaceId, workspaceId), sql`lower(${s.routines.name}) = lower(${learned.name})`));
    if (same) return;
    await tx.insert(s.routines).values({
      workspaceId, name: learned.name, guide: seal(workspaceId, learned.guide), route: seal(workspaceId, withWhy(actual, learned.why)), status: "proposed",
      ...(job ? { recipeId: job.recipe.id } : { draft: seal(workspaceId, learned.draft!) }),
    });
    await tx.update(s.requests).set({ updatedAt: new Date() }).where(eq(s.requests.id, requestId));
  });
}

async function lockRoutine(tx: Tx, user: CurrentUser, id: string) {
  const [routine] = await tx.select().from(s.routines).where(and(eq(s.routines.id, id), eq(s.routines.workspaceId, user.workspaceId)));
  if (!routine) throw gone();
  return routine;
}

/** The lead has read it. From now on Asbuilt prepares these requests, and people still send every answer. */
export async function acceptRoutine(user: CurrentUser, input: { routineId: string; name: string; guide: string; needed: number }) {
  requireLead(user);
  const { workspaceId } = user;
  const routine = await db.transaction(async (tx) => {
    const found = await lockRoutine(tx, user, input.routineId);
    if (found.status !== "proposed") throw new UserError("This routine is already in use.");
    await sameName(tx, user, input.name, found.id);
    await tx.update(s.routines).set({ status: "watching", name: input.name, guide: seal(workspaceId, input.guide), needed: input.needed, countFrom: new Date() }).where(eq(s.routines.id, found.id));
    await record(tx, user, "routine.accept", found.id);
    return found;
  });
  if (routine.draft && !routine.recipeId) {
    try {
      const recipeId = await saveRecipe(user, { name: input.name, recipe: routine.draft.recipe });
      await db.update(s.routines).set({ recipeId, draft: null }).where(eq(s.routines.id, routine.id));
    } catch (error) {
      await db.update(s.routines).set({ status: "proposed" }).where(eq(s.routines.id, routine.id));
      throw error;
    }
  }
  return "Routine accepted. Asbuilt prepares these requests from now on, and people still send the answers.";
}

async function sameName(tx: Tx, user: CurrentUser, name: string, except: string) {
  const rows = await tx.select({ id: s.routines.id, name: s.routines.name }).from(s.routines).where(eq(s.routines.workspaceId, user.workspaceId));
  if (rows.some((row) => row.id !== except && row.name.toLowerCase() === name.toLowerCase())) throw new UserError(`There is already a routine called ${name}.`);
}

export async function saveRoutine(user: CurrentUser, input: { routineId: string; name: string; guide: string; needed: number }) {
  requireLead(user);
  return db.transaction(async (tx) => {
    const routine = await lockRoutine(tx, user, input.routineId);
    if (routine.status === "proposed") throw new UserError("Accept the routine first.");
    await sameName(tx, user, input.name, routine.id);
    // A different description picks different requests, so the record starts again.
    const changed = routine.guide !== input.guide || input.needed > routine.needed;
    await tx.update(s.routines).set({ name: input.name, guide: seal(user.workspaceId, input.guide), needed: input.needed, ...(changed && { status: "watching", permittedBy: null }), ...(routine.guide !== input.guide && { countFrom: new Date() }) }).where(eq(s.routines.id, routine.id));
    await record(tx, user, "routine.save", routine.id);
    return "Routine saved.";
  });
}

export async function deleteRoutine(user: CurrentUser, routineId: string) {
  requireLead(user);
  return db.transaction(async (tx) => {
    const routine = await lockRoutine(tx, user, routineId);
    await tx.delete(s.routines).where(eq(s.routines.id, routine.id));
    await record(tx, user, "routine.delete", routine.id);
    return "Routine deleted. Its recipe stays.";
  });
}

/** Uses the order people really followed on the last request that differed. */
export async function useRoute(user: CurrentUser, input: { routineId: string; requestId: string }) {
  requireLead(user);
  return db.transaction(async (tx) => {
    const routine = await lockRoutine(tx, user, input.routineId);
    const [run] = await tx.select().from(s.routineRuns).where(and(eq(s.routineRuns.requestId, input.requestId), eq(s.routineRuns.routineId, routine.id)));
    if (!run) throw gone();
    const why = new Map(routine.route.map((step) => [step.teamId, step.why]));
    await tx.update(s.routines).set({ route: seal(user.workspaceId, run.actual.map((step) => ({ teamId: step.teamId, why: why.get(step.teamId) ?? step.why }))), status: "watching", permittedBy: null, countFrom: new Date() }).where(eq(s.routines.id, routine.id));
    await record(tx, user, "routine.route", routine.id);
    return "Order changed. The record starts again.";
  });
}

const runsSince = (tx: Tx | typeof db, routine: { id: string; countFrom: Date }) =>
  tx.select({ matched: s.routineRuns.matched, automatic: s.routineRuns.automatic }).from(s.routineRuns)
    .where(and(eq(s.routineRuns.routineId, routine.id), gt(s.routineRuns.createdAt, routine.countFrom))).orderBy(desc(s.routineRuns.createdAt), sql`${s.routineRuns}.rowid desc`).limit(200);

/** Only a lead can allow it, and only after the record is long enough. */
export async function permit(user: CurrentUser, input: { routineId: string; allow: boolean }) {
  requireLead(user);
  return db.transaction(async (tx) => {
    const routine = await lockRoutine(tx, user, input.routineId);
    if (!input.allow) {
      if (routine.status !== "automatic") throw new UserError("Asbuilt doesn't answer these alone.");
      await tx.update(s.routines).set({ status: "watching", permittedBy: null }).where(eq(s.routines.id, routine.id));
      await record(tx, user, "routine.stop", routine.id);
      return "People send these answers again.";
    }
    if (routine.status !== "watching") throw new UserError(routine.status === "proposed" ? "Accept the routine first." : "Asbuilt already answers these alone.");
    if (!routine.recipeId) throw new UserError("This routine has no recipe to answer with.");
    const [form] = await tx.select({ team: s.forms.stopTeamId }).from(s.forms).where(eq(s.forms.workspaceId, user.workspaceId));
    if (!form?.team) throw new UserError("Choose who takes dangerous requests first, on the Form page.");
    const row = inARow(await runsSince(tx, routine));
    if (row < routine.needed) throw new UserError(`It has matched ${row} in a row. It needs ${routine.needed}.`);
    await tx.update(s.routines).set({ status: "automatic", permittedBy: user.id }).where(eq(s.routines.id, routine.id));
    await record(tx, user, "routine.permit", routine.id);
    return "Asbuilt now answers these alone. It still stops for anything dangerous or unclear.";
  });
}

export async function listRoutines(user: CurrentUser) {
  const [routines, teams] = await Promise.all([db.select().from(s.routines).where(eq(s.routines.workspaceId, user.workspaceId)).orderBy(asc(s.routines.name)), teamsOf(user.workspaceId)]);
  const rows = await Promise.all(routines.map(async (routine) => ({
    id: routine.id, name: routine.name, status: routine.status, needed: routine.needed, row: Math.min(inARow(await runsSince(db, routine)), routine.needed),
    route: routine.route.map((step) => teams.find((team) => team.id === step.teamId)?.name ?? "Deleted team"),
  })));
  const order = { proposed: 0, watching: 1, automatic: 2 };
  return rows.sort((a, b) => order[a.status] - order[b.status]);
}

export async function waitingRoutines(user: CurrentUser) {
  const [{ total }] = await db.select({ total: count() }).from(s.routines).where(and(eq(s.routines.workspaceId, user.workspaceId), eq(s.routines.status, "proposed")));
  return total;
}

export async function getRoutine(user: CurrentUser, id: string) {
  if (!isId(id)) return null;
  const [routine] = await db.select().from(s.routines).where(and(eq(s.routines.id, id), eq(s.routines.workspaceId, user.workspaceId)));
  if (!routine) return null;
  const [teams, runs, recent, [recipe], [lead], [form]] = await Promise.all([
    teamsOf(user.workspaceId), runsSince(db, routine),
    db.select({ requestId: s.requests.id, number: s.requests.number, subject: s.requests.subject, matched: s.routineRuns.matched, automatic: s.routineRuns.automatic, differences: s.routineRuns.differences, actual: s.routineRuns.actual, createdAt: s.routineRuns.createdAt })
      .from(s.routineRuns).innerJoin(s.requests, eq(s.requests.id, s.routineRuns.requestId)).where(eq(s.routineRuns.routineId, id)).orderBy(desc(s.routineRuns.createdAt), sql`${s.routineRuns}.rowid desc`).limit(20),
    routine.recipeId ? db.select({ id: s.recipes.id, name: s.recipes.name }).from(s.recipes).where(eq(s.recipes.id, routine.recipeId)) : [],
    routine.permittedBy ? db.select({ name: s.users.name }).from(s.users).where(eq(s.users.id, routine.permittedBy)) : [],
    db.select({ team: s.forms.stopTeamId, paused: s.forms.paused }).from(s.forms).where(eq(s.forms.workspaceId, user.workspaceId)),
  ]);
  const name = (teamId: string) => teams.find((team) => team.id === teamId)?.name ?? "Deleted team";
  const key = (steps: s.RouteStep[]) => steps.map((step) => step.teamId).join();
  const last = recent.find((run) => !run.automatic);
  return {
    ...routine, recipe: recipe ?? null, permittedBy: lead?.name ?? null, stopTeam: !!form?.team, paused: !!form?.paused, row: inARow(runs), recent: recent.map((run) => ({ ...run, route: run.actual.map((step) => name(step.teamId)) })),
    steps: routine.route.map((step) => ({ ...step, team: name(step.teamId) })),
    /** Set when people last used another order, so a lead can adopt it. */
    otherRoute: last && !last.matched && key(last.actual) !== key(routine.route) ? { requestId: last.requestId, teams: last.actual.map((step) => name(step.teamId)) } : null,
  };
}

export const recipesFor = (user: CurrentUser) => db.select({ id: s.recipes.id, name: s.recipes.name }).from(s.recipes)
  .where(and(eq(s.recipes.workspaceId, user.workspaceId), inArray(s.recipes.id, db.select({ id: s.recipeVersions.recipeId }).from(s.recipeVersions).where(eq(s.recipeVersions.status, "live"))))).orderBy(asc(s.recipes.name)).limit(200);
