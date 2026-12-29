import "server-only";
import { and, asc, desc, eq, ne, notExists, sql } from "drizzle-orm";
import { db, type Queryable, type Tx } from "@/db";
import { lookup, seal } from "@/db/sealed";
import * as s from "@/db/schema";
import { prove, type PastJob, type Proof } from "@/lib/engine/prove";
import { isRead, type Field, type Fix, type Fixes, type Readings, type Recipe } from "@/lib/engine/types";
import { check, clean, comparable, prepare, questions, same } from "@/lib/engine/work";
import { UserError } from "./errors";
import { improveGuide, readFields, type Evidence } from "./reader";
import type { CurrentUser } from "./session";

const MAX_DRAFTS = 50;
const PROOF_LIMIT = 200;
/** Testing new instructions means reading each past job again, so fewer are used. */
const REREAD_LIMIT = 10;
const notFound = () => new UserError("This is no longer available.");

export function requireLead(user: CurrentUser) {
  if (user.role !== "lead") throw new UserError("Only a lead engineer can do this.");
}

export async function record(tx: Queryable, user: CurrentUser, action: string, targetId: string) {
  await tx.insert(s.auditLog).values({ workspaceId: user.workspaceId, userId: user.id, action, targetId });
}

export async function createWorkspace(input: { workspace: string; name: string; email: string; passwordHash: string }) {
  return db.transaction(async (tx) => {
    const [workspace] = await tx.insert(s.workspaces).values({ name: input.workspace }).returning({ id: s.workspaces.id });
    const [user] = await tx
      .insert(s.users)
      .values({ workspaceId: workspace.id, name: input.name, email: input.email, passwordHash: input.passwordHash, role: "lead" })
      .onConflictDoNothing({ target: s.users.email })
      .returning({ id: s.users.id });
    if (!user) throw new UserError("This email already has an account. Sign in instead.");
    return user.id;
  });
}

// Recipes

async function lockRecipe(tx: Tx, workspaceId: string, recipeId: string) {
  const [recipe] = await tx.select().from(s.recipes).where(and(eq(s.recipes.id, recipeId), eq(s.recipes.workspaceId, workspaceId)));
  if (!recipe) throw notFound();
  return recipe;
}

async function liveVersion(q: Queryable, workspaceId: string, recipeId: string) {
  const [live] = await q.select().from(s.recipeVersions)
    .where(and(eq(s.recipeVersions.recipeId, recipeId), eq(s.recipeVersions.workspaceId, workspaceId), eq(s.recipeVersions.status, "live")));
  if (!live) throw notFound();
  return live;
}

async function nextNumber(tx: Tx, recipeId: string) {
  const [row] = await tx.select({ last: sql<number>`coalesce(max(${s.recipeVersions.number}), 0)`.mapWith(Number) }).from(s.recipeVersions).where(eq(s.recipeVersions.recipeId, recipeId));
  return row.last + 1;
}

const retire = (tx: Tx, recipeId: string) =>
  tx.update(s.recipeVersions).set({ status: "retired" }).where(and(eq(s.recipeVersions.recipeId, recipeId), eq(s.recipeVersions.status, "live")));

/** A lead writes or edits a recipe, so it is live at once. */
export async function saveRecipe(user: CurrentUser, input: { recipeId?: string; versionId?: string; recordingId?: string; name: string; recipe: Recipe }) {
  requireLead(user);
  const recipe = check(input.recipe);
  const id = await db.transaction(async (tx) => {
    const { workspaceId } = user;
    let recipeId = input.recipeId;
    if (recipeId) {
      await lockRecipe(tx, workspaceId, recipeId);
      if ((await liveVersion(tx, workspaceId, recipeId)).id !== input.versionId) throw new UserError("The recipe changed while you were editing. Open it again.");
      await tx.update(s.recipes).set({ name: input.name }).where(eq(s.recipes.id, recipeId));
      await retire(tx, recipeId);
      // Permission was earned with the old recipe, so it has to be earned again.
      await tx.update(s.routines).set({ countFrom: new Date(), status: sql`case when ${s.routines.status} = 'automatic' then 'watching' else ${s.routines.status} end` }).where(eq(s.routines.recipeId, recipeId));
    } else {
      [{ id: recipeId }] = await tx.insert(s.recipes).values({ workspaceId, name: input.name }).returning({ id: s.recipes.id });
    }
    await tx.insert(s.recipeVersions).values({ workspaceId, recipeId, number: await nextNumber(tx, recipeId), recipe: seal(workspaceId, recipe), status: "live", approvedBy: user.id });
    if (input.recordingId) await tx.delete(s.recordings).where(and(eq(s.recordings.id, input.recordingId), eq(s.recordings.workspaceId, workspaceId)));
    await record(tx, user, "recipe.save", recipeId);
    return recipeId;
  });
  if (input.recipeId) await refresh(user.workspaceId, id, true);
  return id;
}

// Jobs

const sealDraft = (workspaceId: string, recipe: Recipe, readings: Readings, fixes: Fixes) =>
  ({ readings: seal(workspaceId, readings), fixes: seal(workspaceId, fixes), values: seal(workspaceId, prepare(recipe, readings, fixes)) });

export type SourceInput = { source: string; origin: string; text: string };

export async function createJob({ workspaceId }: Pick<CurrentUser, "workspaceId">, input: { recipeId: string; title: string; client: string; sources: SourceInput[] }) {
  const live = await liveVersion(db, workspaceId, input.recipeId);
  const evidence = live.recipe.sources.flatMap((source) => {
    const given = input.sources.find((row) => row.source === source.key && row.text);
    if (given) return [given];
    return source.text ? [{ source: source.key, origin: "Saved in the recipe", text: source.text }] : [];
  });
  if (!evidence.some((row) => input.sources.some((given) => given.source === row.source && given.text))) throw new UserError("Add at least one source for this job.");
  const readings = await readFields(live.recipe, evidence);

  return db.transaction(async (tx) => {
    const [{ number }] = await tx.update(s.workspaces).set({ lastRequest: sql`${s.workspaces.lastRequest} + 1` }).where(eq(s.workspaces.id, workspaceId)).returning({ number: s.workspaces.lastRequest });
    const [client] = await tx.insert(s.clients).values({ workspaceId, name: seal(workspaceId, input.client), nameKey: lookup(workspaceId, input.client) })
      .onConflictDoUpdate({ target: [s.clients.workspaceId, s.clients.nameKey], set: { name: seal(workspaceId, input.client) } }).returning({ id: s.clients.id });
    const [job] = await tx.insert(s.jobs)
      .values({ workspaceId, clientId: client.id, recipeId: input.recipeId, reference: `JOB-${number}`, title: seal(workspaceId, input.title), receivedAt: new Date() })
      .returning({ id: s.jobs.id });
    await tx.insert(s.evidence).values(evidence.map(({ source, origin, text }) => ({ workspaceId, jobId: job.id, source, origin: seal(workspaceId, origin), text: seal(workspaceId, text) })));
    await tx.insert(s.drafts).values({ workspaceId, jobId: job.id, number: 1, ...sealDraft(workspaceId, live.recipe, readings, {}), versionId: live.id });
    await tx.insert(s.workEvents).values({ workspaceId, jobId: job.id, text: seal(workspaceId, "Prepared the work") });
    return job.id;
  });
}

const evidenceOf = (q: Queryable, jobId: string): Promise<Evidence[]> => q.select({ source: s.evidence.source, text: s.evidence.text }).from(s.evidence).where(eq(s.evidence.jobId, jobId));

/** Locks a job and checks the person is acting on the draft they can see. */
async function lockOpenJob(tx: Tx, workspaceId: string, jobId: string, draftId: string) {
  const [job] = await tx.select().from(s.jobs).where(and(eq(s.jobs.id, jobId), eq(s.jobs.workspaceId, workspaceId)));
  if (!job) throw notFound();
  if (job.status !== "review") throw new UserError("This work is already signed off.");
  const [draft] = await tx.select().from(s.drafts).where(eq(s.drafts.jobId, jobId)).orderBy(desc(s.drafts.number)).limit(1);
  if (!draft || draft.id !== draftId) throw new UserError("The work changed. Check the new version first.");
  const [version] = await tx.select().from(s.recipeVersions).where(eq(s.recipeVersions.id, draft.versionId));
  return { job, draft, recipe: version.recipe };
}

/** Changes one value on a job, then tries to learn from it. The change is kept even if learning fails. */
export async function correct(user: CurrentUser, input: { jobId: string; draftId: string; field: string; source?: string; value?: string; reason: string }) {
  const { workspaceId } = user;
  const saved = await db.transaction(async (tx) => {
    const { job, draft, recipe } = await lockOpenJob(tx, workspaceId, input.jobId, input.draftId);
    if (draft.number >= MAX_DRAFTS) throw new UserError("This work has too many changes.");
    const field = recipe.fields.find((row) => row.key === input.field);
    if (!field) throw notFound();
    if (field.kind === "formula") throw new UserError("This value is calculated. Change the values it uses instead.");
    let fix: Fix;
    if (input.source) {
      if (!isRead(field) || !draft.readings.found[input.source]?.[field.key]) throw new UserError("This source doesn't have the value.");
      fix = { source: input.source };
    } else {
      const value = clean(field.kind, input.value ?? "");
      if (value === null) throw new UserError(field.kind === "number" ? `Enter ${field.label} as a number.` : field.kind === "date" ? `Enter ${field.label} as a date.` : `Enter ${field.label}.`);
      fix = { value };
    }
    const fixes: Fixes = { ...draft.fixes, [field.key]: fix };
    const values = prepare(recipe, draft.readings, fixes);
    const from = draft.values[field.key]?.value;
    const to = values[field.key].value;
    if (same(field.kind, from, to) && from === to) throw new UserError("The work already uses this value.");
    await tx.insert(s.drafts).values({ workspaceId, jobId: job.id, number: draft.number + 1, ...sealDraft(workspaceId, recipe, draft.readings, fixes), versionId: draft.versionId });
    const [correction] = await tx.insert(s.corrections)
      .values({ workspaceId, jobId: job.id, userId: user.id, field: field.key, fromValue: seal(workspaceId, from ?? ""), toValue: seal(workspaceId, to), reason: seal(workspaceId, input.reason) }).returning({ id: s.corrections.id });
    await tx.insert(s.workEvents).values({ workspaceId, jobId: job.id, userId: user.id, text: seal(workspaceId, `Changed ${field.label}`) });
    return { correctionId: correction.id, recipeId: job.recipeId, field: field.key, from: from ?? "", to };
  });
  try {
    const taught = await learn(user, { ...saved, jobId: input.jobId, source: input.source, reason: input.reason });
    if (taught === "ready") return "Change saved. A better recipe is ready to approve.";
    if (taught === "rejected") return "Change saved. Past work shows it shouldn't become a rule.";
    if (taught === "unsure") return "Change saved for this job only. Asbuilt couldn't find a rule that gives your value.";
    return "Change saved for this job only.";
  } catch (error) {
    if (!(error instanceof UserError)) console.error("Learning failed", error instanceof Error ? error.name : "unknown");
    return "Change saved, but Asbuilt couldn't learn from it this time.";
  }
}

const withField = (recipe: Recipe, field: Field): Recipe => ({ ...recipe, fields: recipe.fields.map((row) => (row.key === field.key ? field : row)) });
const ruleOf = (field: Field) => ({ field: field.key, source: field.source, guide: field.guide });

/** What signed-off work says about a changed field. New instructions are tried by reading the old sources again. */
async function test(workspaceId: string, recipeId: string, recipe: Recipe, current: Field, proposed: Field, learnedFrom?: string): Promise<Proof> {
  const reread = current.guide !== proposed.guide;
  const rows = await db.select({ id: s.jobs.id, reference: s.jobs.reference, readings: s.drafts.readings, values: s.drafts.values })
    .from(s.signOffs).innerJoin(s.jobs, eq(s.jobs.id, s.signOffs.jobId)).innerJoin(s.drafts, eq(s.drafts.id, s.signOffs.draftId))
    .where(and(eq(s.jobs.workspaceId, workspaceId), eq(s.jobs.recipeId, recipeId), learnedFrom ? ne(s.jobs.id, learnedFrom) : undefined))
    .orderBy(desc(s.signOffs.createdAt)).limit(reread ? REREAD_LIMIT : PROOF_LIMIT);
  const give = (field: Field, readings: Readings) => prepare({ ...recipe, fields: [field] }, readings)[field.key]?.value;
  const past = await Promise.all(rows.filter((row) => row.values[current.key]).map(async (row): Promise<PastJob> => {
    const approved = row.values[current.key].value;
    const readings = reread && !(current.kind === "written" && approved.length > 80)
      ? await readFields(recipe, await evidenceOf(db, row.id), [proposed]) : row.readings;
    return { id: row.id, reference: row.reference, approved, current: give(current, row.readings), proposed: give(proposed, readings) };
  }));
  return prove(current, past);
}

/** Turns one correction into a proposed version of the recipe and tests it on past work. */
async function learn(user: CurrentUser, input: { correctionId: string; recipeId: string; jobId: string; field: string; source?: string; from: string; to: string; reason: string }) {
  const { workspaceId } = user;
  const live = await liveVersion(db, workspaceId, input.recipeId);
  const current = live.recipe.fields.find((row) => row.key === input.field);
  if (!current || current.kind === "formula") return null;
  let proposed: Field;
  if (input.source) {
    if (current.source === input.source || !live.recipe.sources.some((row) => row.key === input.source)) return null;
    proposed = { ...current, source: input.source };
  } else {
    const guide = await improveGuide(current, await evidenceOf(db, input.jobId), input);
    if (!guide) return null;
    proposed = { ...current, guide };
    // A rule that doesn't give this person's own answer hasn't understood them.
    const again = prepare({ ...live.recipe, fields: [proposed] }, await readFields(live.recipe, await evidenceOf(db, input.jobId), [proposed]))[current.key]?.value;
    if (comparable(current, input.to) && !same(current.kind, again, input.to)) return "unsure";
  }
  const proof = await test(workspaceId, input.recipeId, live.recipe, current, proposed, input.jobId);
  const change = ruleOf(proposed);
  return db.transaction(async (tx) => {
    await lockRecipe(tx, workspaceId, input.recipeId);
    if ((await liveVersion(tx, workspaceId, input.recipeId)).id !== live.id) throw new UserError("The recipe changed while Asbuilt was learning.");
    const waiting = await tx.select().from(s.recipeVersions).where(and(eq(s.recipeVersions.recipeId, input.recipeId), eq(s.recipeVersions.status, "ready")));
    const match = waiting.find((row) => row.change?.field === change.field && row.change.source === change.source && row.change.guide === change.guide);
    const version = match ?? (await tx.insert(s.recipeVersions).values({
      workspaceId, recipeId: input.recipeId, number: await nextNumber(tx, input.recipeId), recipe: seal(workspaceId, withField(live.recipe, proposed)), change: seal(workspaceId, change),
      proof: seal(workspaceId, proof), testedAgainstId: live.id, status: proof.passes ? "ready" : "rejected",
    }).returning())[0];
    await tx.update(s.corrections).set({ taughtVersionId: version.id }).where(eq(s.corrections.id, input.correctionId));
    return version.status;
  });
}

export async function signOff(user: CurrentUser, input: { jobId: string; draftId: string }, within?: Tx) {
  const run = async (tx: Tx) => {
    const { job, draft, recipe } = await lockOpenJob(tx, user.workspaceId, input.jobId, input.draftId);
    const missing = recipe.fields.find((field) => !draft.values[field.key]);
    if (missing) throw new UserError(`${missing.label} has no value yet.`);
    await tx.insert(s.signOffs).values({ jobId: job.id, workspaceId: user.workspaceId, draftId: draft.id, userId: user.id });
    await tx.update(s.jobs).set({ status: "signed_off" }).where(eq(s.jobs.id, job.id));
    await tx.insert(s.workEvents).values({ workspaceId: user.workspaceId, jobId: job.id, userId: user.id, text: seal(user.workspaceId, "Signed off the work") });
    return "Work signed off.";
  };
  return within ? run(within) : db.transaction(run);
}

/** Prepares waiting work again with the live recipe, unless a person has already changed it. */
async function refresh(workspaceId: string, recipeId: string, reread: boolean) {
  const live = await liveVersion(db, workspaceId, recipeId);
  const open = await db.select({ id: s.jobs.id }).from(s.jobs)
    .where(and(eq(s.jobs.workspaceId, workspaceId), eq(s.jobs.recipeId, recipeId), eq(s.jobs.status, "review"),
      notExists(db.select({ id: s.corrections.id }).from(s.corrections).where(eq(s.corrections.jobId, s.jobs.id)))))
    .orderBy(desc(s.jobs.receivedAt)).limit(reread ? REREAD_LIMIT : PROOF_LIMIT);
  await Promise.allSettled(open.map(async ({ id }) => {
    const readings = reread ? await readFields(live.recipe, await evidenceOf(db, id)) : null;
    await db.transaction(async (tx) => {
      const [job] = await tx.select().from(s.jobs).where(eq(s.jobs.id, id));
      const [draft] = await tx.select().from(s.drafts).where(eq(s.drafts.jobId, id)).orderBy(desc(s.drafts.number)).limit(1);
      if (job?.status !== "review" || Object.keys(draft.fixes).length || draft.number >= MAX_DRAFTS) return;
      const next = readings ?? draft.readings;
      await tx.insert(s.drafts).values({ workspaceId, jobId: id, number: draft.number + 1, ...sealDraft(workspaceId, live.recipe, next, {}), versionId: live.id });
      await tx.insert(s.workEvents).values({ workspaceId, jobId: id, text: seal(workspaceId, `Prepared the work again with version ${live.number}`) });
    });
  }));
}

// Approval

const ownVersion = (user: CurrentUser, versionId: string) => and(eq(s.recipeVersions.id, versionId), eq(s.recipeVersions.workspaceId, user.workspaceId));
async function lockVersion(tx: Tx, user: CurrentUser, versionId: string) {
  const [found] = await tx.select({ recipeId: s.recipeVersions.recipeId }).from(s.recipeVersions).where(ownVersion(user, versionId));
  if (!found) throw notFound();
  await lockRecipe(tx, user.workspaceId, found.recipeId);
  return (await tx.select().from(s.recipeVersions).where(ownVersion(user, versionId)))[0];
}

/** Tested again at approval, because work signed off since then may change the result. */
export async function approveVersion(user: CurrentUser, versionId: string) {
  requireLead(user);
  const [version] = await db.select().from(s.recipeVersions).where(ownVersion(user, versionId));
  if (!version) throw notFound();
  const { change } = version;
  if (version.status !== "ready" || !change) throw new UserError("This version is not waiting for approval.");
  const live = await liveVersion(db, user.workspaceId, version.recipeId);
  const current = live.recipe.fields.find((row) => row.key === change.field);
  if (!current || current.kind === "formula" || (isRead(current) && !live.recipe.sources.some((row) => row.key === change.source))) throw new UserError("The recipe no longer has this field.");
  const [taughtBy] = await db.select({ jobId: s.corrections.jobId }).from(s.corrections).where(eq(s.corrections.taughtVersionId, versionId)).orderBy(asc(s.corrections.createdAt)).limit(1);
  const proposed = { ...current, source: change.source, guide: change.guide };
  const proof = await test(user.workspaceId, version.recipeId, live.recipe, current, proposed, taughtBy?.jobId);
  await db.transaction(async (tx) => {
    const locked = await lockVersion(tx, user, versionId);
    if (locked.status !== "ready") throw new UserError("This version is not waiting for approval.");
    if ((await liveVersion(tx, user.workspaceId, version.recipeId)).id !== live.id) throw new UserError("The recipe just changed. Try again.");
    if (proof.passes) await retire(tx, version.recipeId);
    await tx.update(s.recipeVersions).set({ recipe: seal(user.workspaceId, withField(live.recipe, proposed)), proof: seal(user.workspaceId, proof), testedAgainstId: live.id, ...(proof.passes ? { status: "live" as const, approvedBy: user.id } : { status: "rejected" as const }) }).where(eq(s.recipeVersions.id, versionId));
    if (proof.passes) await record(tx, user, "version.approve", versionId);
  });
  if (!proof.passes) throw new UserError("Newer work shows this version gets something wrong, so it was rejected.");
  await refresh(user.workspaceId, version.recipeId, current.guide !== proposed.guide);
  return "Recipe updated.";
}

export async function rejectVersion(user: CurrentUser, versionId: string) {
  requireLead(user);
  return db.transaction(async (tx) => {
    const version = await lockVersion(tx, user, versionId);
    if (version.status !== "ready") throw new UserError("This version is not waiting for approval.");
    await tx.update(s.recipeVersions).set({ status: "rejected" }).where(eq(s.recipeVersions.id, version.id));
    await record(tx, user, "version.reject", version.id);
    return "Version rejected.";
  });
}

export async function restoreVersion(user: CurrentUser, versionId: string) {
  requireLead(user);
  const version = await db.transaction(async (tx) => {
    const found = await lockVersion(tx, user, versionId);
    if (found.status !== "retired") throw new UserError("Only an earlier live version can be restored.");
    await retire(tx, found.recipeId);
    await tx.update(s.recipeVersions).set({ status: "live", approvedBy: user.id }).where(eq(s.recipeVersions.id, found.id));
    await record(tx, user, "version.restore", found.id);
    return found;
  });
  await refresh(user.workspaceId, version.recipeId, true);
  return `Version ${version.number} restored.`;
}

export const needsLook = (recipe: Recipe, readings: Readings, fixes: Fixes) => questions(recipe, readings, fixes).length > 0;
