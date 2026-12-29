import "server-only";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import type { CurrentUser } from "./session";
import { needsLook } from "./work";

export const PAGE_SIZE = 8;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: string) => UUID.test(value);

/** Names and titles are encrypted, so the database can't search them. The newest ones are searched here instead. */
export const SEARCHED = 2000;
export const matches = (search: string, ...texts: string[]) => texts.some((text) => text.toLowerCase().includes(search.toLowerCase()));
const pageOf = <T>(rows: T[], page: number) => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

export type JobStatus = "review" | "signed_off";

export async function listJobs(user: CurrentUser, filter: { status?: JobStatus; search?: string; clientId?: string; page: number }) {
  const where = and(
    eq(s.jobs.workspaceId, user.workspaceId),
    filter.status && eq(s.jobs.status, filter.status),
    filter.clientId ? eq(s.jobs.clientId, filter.clientId) : undefined,
  );
  const jobs = db
    .select({ id: s.jobs.id, reference: s.jobs.reference, title: s.jobs.title, client: s.clients.name, recipe: s.recipes.name, receivedAt: s.jobs.receivedAt, status: s.jobs.status })
    .from(s.jobs).innerJoin(s.clients, eq(s.clients.id, s.jobs.clientId)).innerJoin(s.recipes, eq(s.recipes.id, s.jobs.recipeId))
    .where(where).orderBy(desc(s.jobs.receivedAt), s.jobs.id);
  const { search } = filter;
  let rows, total;
  if (search) {
    const found = (await jobs.limit(SEARCHED)).filter((row) => matches(search, row.title, row.reference, row.client, row.recipe));
    [rows, total] = [pageOf(found, filter.page), found.length];
  } else {
    [rows, [{ total }]] = await Promise.all([jobs.limit(PAGE_SIZE).offset((filter.page - 1) * PAGE_SIZE), db.select({ total: count() }).from(s.jobs).where(where)]);
  }
  const drafts = rows.length
    ? await db.select({ jobId: s.drafts.jobId, readings: s.drafts.readings, fixes: s.drafts.fixes, recipe: s.recipeVersions.recipe })
        .from(s.drafts).innerJoin(s.recipeVersions, eq(s.recipeVersions.id, s.drafts.versionId))
        .where(and(inArray(s.drafts.jobId, rows.map((row) => row.id)), sql`${s.drafts.number} = (select max(d.number) from drafts d where d.job_id = ${s.drafts.jobId})`))
    : [];
  const byJob = new Map(drafts.map((draft) => [draft.jobId, draft]));
  return {
    total,
    rows: rows.map((row) => {
      const draft = byJob.get(row.id);
      return { ...row, look: row.status === "review" && !!draft && needsLook(draft.recipe, draft.readings, draft.fixes) };
    }),
  };
}

export async function getJob(user: CurrentUser, id: string) {
  if (!isId(id)) return null;
  const [job] = await db
    .select({ id: s.jobs.id, reference: s.jobs.reference, title: s.jobs.title, status: s.jobs.status, recipe: { id: s.recipes.id, name: s.recipes.name }, client: { id: s.clients.id, name: s.clients.name } })
    .from(s.jobs).innerJoin(s.clients, eq(s.clients.id, s.jobs.clientId)).innerJoin(s.recipes, eq(s.recipes.id, s.jobs.recipeId))
    .where(and(eq(s.jobs.id, id), eq(s.jobs.workspaceId, user.workspaceId)));
  if (!job) return null;
  const [[draft], evidence, events, corrections] = await Promise.all([
    db
      .select({ id: s.drafts.id, readings: s.drafts.readings, fixes: s.drafts.fixes, values: s.drafts.values, version: s.recipeVersions.number, versionId: s.recipeVersions.id, recipe: s.recipeVersions.recipe })
      .from(s.drafts).innerJoin(s.recipeVersions, eq(s.recipeVersions.id, s.drafts.versionId))
      .where(eq(s.drafts.jobId, id)).orderBy(desc(s.drafts.number)).limit(1),
    db.select({ source: s.evidence.source, origin: s.evidence.origin, text: s.evidence.text }).from(s.evidence).where(eq(s.evidence.jobId, id)),
    db
      .select({ id: s.workEvents.id, text: s.workEvents.text, by: s.users.name, createdAt: s.workEvents.createdAt })
      .from(s.workEvents).leftJoin(s.users, eq(s.users.id, s.workEvents.userId))
      .where(eq(s.workEvents.jobId, id)).orderBy(desc(s.workEvents.createdAt), sql`${s.workEvents}.rowid desc`).limit(100),
    db
      .select({ field: s.corrections.field, from: s.corrections.fromValue, reason: s.corrections.reason, versionId: s.recipeVersions.id, versionStatus: s.recipeVersions.status })
      .from(s.corrections).leftJoin(s.recipeVersions, eq(s.recipeVersions.id, s.corrections.taughtVersionId))
      .where(eq(s.corrections.jobId, id)).orderBy(desc(s.corrections.createdAt), sql`${s.corrections}.rowid desc`),
  ]);
  return draft ? { ...job, draft, evidence, events, corrections } : null;
}

export async function listRecipes(user: CurrentUser) {
  return db
    .select({
      id: s.recipes.id, name: s.recipes.name,
      live: sql<number>`max(${s.recipeVersions.number}) filter (where ${s.recipeVersions.status} = 'live')`.mapWith(Number),
      waiting: sql<number>`count(*) filter (where ${s.recipeVersions.status} = 'ready')`.mapWith(Number),
    })
    .from(s.recipes).innerJoin(s.recipeVersions, eq(s.recipeVersions.recipeId, s.recipes.id))
    .where(eq(s.recipes.workspaceId, user.workspaceId)).groupBy(s.recipes.id).orderBy(asc(s.recipes.name)).limit(200);
}

export async function getRecipe(user: CurrentUser, id: string, page = 1) {
  if (!isId(id)) return null;
  const mine = and(eq(s.recipeVersions.recipeId, id), eq(s.recipeVersions.workspaceId, user.workspaceId));
  const [[live], versions, [{ total }]] = await Promise.all([
    db.select({ id: s.recipes.id, name: s.recipes.name, versionId: s.recipeVersions.id, number: s.recipeVersions.number, recipe: s.recipeVersions.recipe })
      .from(s.recipeVersions).innerJoin(s.recipes, eq(s.recipes.id, s.recipeVersions.recipeId)).where(and(mine, eq(s.recipeVersions.status, "live"))),
    db.select({ id: s.recipeVersions.id, number: s.recipeVersions.number, status: s.recipeVersions.status, createdAt: s.recipeVersions.createdAt })
      .from(s.recipeVersions).where(mine).orderBy(desc(s.recipeVersions.number)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(s.recipeVersions).where(mine),
  ]);
  return live ? { ...live, versions, total } : null;
}

export async function getVersion(user: CurrentUser, recipeId: string, id: string) {
  if (!isId(id) || !isId(recipeId)) return null;
  const [version] = await db
    .select({
      id: s.recipeVersions.id, number: s.recipeVersions.number, status: s.recipeVersions.status, recipe: s.recipeVersions.recipe, change: s.recipeVersions.change,
      proof: s.recipeVersions.proof, testedAgainstId: s.recipeVersions.testedAgainstId, name: s.recipes.name,
    })
    .from(s.recipeVersions).innerJoin(s.recipes, eq(s.recipes.id, s.recipeVersions.recipeId))
    .where(and(eq(s.recipeVersions.id, id), eq(s.recipeVersions.recipeId, recipeId), eq(s.recipeVersions.workspaceId, user.workspaceId)));
  if (!version) return null;
  const [[against], [lesson]] = await Promise.all([
    version.testedAgainstId
      ? db.select({ number: s.recipeVersions.number, recipe: s.recipeVersions.recipe }).from(s.recipeVersions)
          .where(and(eq(s.recipeVersions.id, version.testedAgainstId), eq(s.recipeVersions.workspaceId, user.workspaceId)))
      : Promise.resolve([]),
    db.select({ jobId: s.jobs.id, reference: s.jobs.reference, reason: s.corrections.reason, by: s.users.name })
      .from(s.corrections).innerJoin(s.jobs, eq(s.jobs.id, s.corrections.jobId)).innerJoin(s.users, eq(s.users.id, s.corrections.userId))
      .where(eq(s.corrections.taughtVersionId, id)).orderBy(s.corrections.createdAt).limit(1),
  ]);
  return { ...version, against, lesson };
}

export async function listClients(user: CurrentUser, filter: { search?: string; page: number }) {
  const found = (await namesOf(user, SEARCHED)).filter((row) => !filter.search || matches(filter.search, row.name));
  return { rows: pageOf(found, filter.page), total: found.length };
}
/** Sorted here, because the database sees only encrypted names. */
async function namesOf(user: CurrentUser, max: number) {
  const rows = await db.select({ id: s.clients.id, name: s.clients.name }).from(s.clients).where(eq(s.clients.workspaceId, user.workspaceId)).limit(max);
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getClient(user: CurrentUser, id: string) {
  if (!isId(id)) return null;
  const [client] = await db.select({ id: s.clients.id, name: s.clients.name }).from(s.clients).where(and(eq(s.clients.id, id), eq(s.clients.workspaceId, user.workspaceId)));
  return client ?? null;
}

export async function clientNames(user: CurrentUser) {
  return (await namesOf(user, 500)).map((row) => row.name);
}
