import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sealedBytes, sealedJson, sealedText } from "./sealed";
import type { Proof } from "@/lib/engine/prove";
import type { Fixes, Readings, Recipe, Values } from "@/lib/engine/types";

const now = () => new Date();
const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const boolean = (name: string) => integer(name, { mode: "boolean" });
const id = () => text("id").primaryKey().$defaultFn(() => randomUUID());
const createdAt = () => time("created_at").notNull().$defaultFn(now);
const workspaceId = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

export const role = ["engineer", "lead"] as const;
export const jobStatus = ["review", "signed_off"] as const;
export const versionStatus = ["ready", "live", "rejected", "retired"] as const;
export const stepKind = ["screen", "note"] as const;
export const codePurpose = ["signup", "reset"] as const;

export const workspaces = sqliteTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  /** The number given to the last request, so references never repeat. */
  lastRequest: integer("last_request").notNull().default(0),
  createdAt: createdAt(),
});

export const users = sqliteTable("users", {
  id: id(),
  workspaceId: workspaceId(),
  name: text("name").notNull(),
  /** Stored in lower case. Empty once the person is removed, so history keeps their name. */
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  role: text("role", { enum: role }).notNull(),
}, (t) => [index("users_workspaceId").on(t.workspaceId)]);

export const sessions = sqliteTable("sessions", {
  /** Keyed hash of the cookie, so a leaked table cannot be used to sign in. */
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: time("expires_at").notNull(),
}, (t) => [index("sessions_userId").on(t.userId)]);

export type Signup = { workspace: string; name: string; passwordHash: string };

/** A code sent by email. The row belongs to one browser, so a code asked for elsewhere never fits it. */
export const emailCodes = sqliteTable("email_codes", {
  tokenHash: text("token_hash").primaryKey(),
  purpose: text("purpose", { enum: codePurpose }).notNull(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  /** Kept here until the email is confirmed. Empty if the email already has an account. */
  signup: text("signup", { mode: "json" }).$type<Signup>(),
  /** Whose password to reset. Empty if nobody has this email. */
  userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: time("expires_at").notNull(),
}, (t) => [index("email_codes_expiresAt").on(t.expiresAt)]);

export const invites = sqliteTable("invites", {
  id: id(),
  workspaceId: workspaceId(),
  email: text("email").notNull(),
  role: text("role", { enum: role }).notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: time("expires_at").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("invites_workspaceId_email").on(t.workspaceId, t.email)]);

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").notNull(),
  windowStart: time("window_start").notNull(),
  count: integer("count").notNull().default(1),
}, (t) => [primaryKey({ columns: [t.key, t.windowStart] })]);

export const clients = sqliteTable("clients", {
  id: id(),
  workspaceId: workspaceId(),
  name: sealedText("name").notNull(),
  /** A keyed hash of the name, so each client is kept once. */
  nameKey: text("name_key").notNull(),
}, (t) => [uniqueIndex("clients_workspaceId_nameKey").on(t.workspaceId, t.nameKey)]);

/** Who changed a recipe, a connection or the team. Written with the change itself. */
export const auditLog = sqliteTable("audit_log", {
  id: id(),
  workspaceId: workspaceId(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetId: text("target_id").notNull(),
  createdAt: createdAt(),
}, (t) => [index("audit_log_workspaceId_createdAt").on(t.workspaceId, t.createdAt)]);

/** One person doing the work once. The screens are deleted as soon as the recipe is made. */
export const recordings = sqliteTable("recordings", {
  id: id(),
  workspaceId: workspaceId(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** What Gemini made of it, waiting for the person to check. */
  draft: sealedJson<Recipe>("draft"),
  createdAt: createdAt(),
}, (t) => [index("recordings_workspaceId_createdAt").on(t.workspaceId, t.createdAt)]);

export const recordingSteps = sqliteTable("recording_steps", {
  id: id(),
  recordingId: text("recording_id").notNull().references(() => recordings.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: stepKind }).notNull(),
  note: sealedText("note"),
  image: sealedBytes("image"),
  createdAt: createdAt(),
}, (t) => [index("recording_steps_recordingId_createdAt").on(t.recordingId, t.createdAt)]);

export const recipes = sqliteTable("recipes", {
  id: id(),
  workspaceId: workspaceId(),
  name: text("name").notNull(),
  createdAt: createdAt(),
}, (t) => [index("recipes_workspaceId").on(t.workspaceId)]);

/** The one field a correction changed. Empty when a person edited the recipe. */
export type RecipeChange = { field: string; source: string; guide: string };

export const recipeVersions = sqliteTable("recipe_versions", {
  id: id(),
  workspaceId: workspaceId(),
  recipeId: text("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  recipe: sealedJson<Recipe>("recipe").notNull(),
  change: sealedJson<RecipeChange>("change"),
  status: text("status", { enum: versionStatus }).notNull(),
  proof: sealedJson<Proof>("proof"),
  /** The live version this one was tested against. */
  testedAgainstId: text("tested_against_id"),
  approvedBy: text("approved_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("recipe_versions_recipeId_number").on(t.recipeId, t.number),
  uniqueIndex("one_live_version").on(t.recipeId).where(sql`${t.status} = 'live'`),
]);

export const jobs = sqliteTable("jobs", {
  id: id(),
  workspaceId: workspaceId(),
  clientId: text("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  recipeId: text("recipe_id").notNull().references(() => recipes.id, { onDelete: "cascade" }),
  reference: text("reference").notNull(),
  title: sealedText("title").notNull(),
  status: text("status", { enum: jobStatus }).notNull().default("review"),
  receivedAt: time("received_at").notNull(),
}, (t) => [uniqueIndex("jobs_workspaceId_reference").on(t.workspaceId, t.reference), index("jobs_workspaceId_status_receivedAt").on(t.workspaceId, t.status, t.receivedAt)]);

/** A copy of what was read, so past work can be replayed fairly. */
export const evidence = sqliteTable("evidence", {
  id: id(),
  workspaceId: workspaceId(),
  jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  /** The source's key in the recipe. */
  source: text("source").notNull(),
  /** Where it came from: a file name, an app or typed in. */
  origin: sealedText("origin").notNull(),
  text: sealedText("text").notNull(),
}, (t) => [uniqueIndex("evidence_jobId_source").on(t.jobId, t.source)]);

export const drafts = sqliteTable("drafts", {
  id: id(),
  workspaceId: workspaceId(),
  jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  readings: sealedJson<Readings>("readings").notNull(),
  fixes: sealedJson<Fixes>("fixes").notNull(),
  values: sealedJson<Values>("values").notNull(),
  versionId: text("version_id").notNull().references(() => recipeVersions.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("drafts_jobId_number").on(t.jobId, t.number)]);

export const corrections = sqliteTable("corrections", {
  id: id(),
  workspaceId: workspaceId(),
  jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  field: text("field").notNull(),
  fromValue: sealedText("from_value").notNull(),
  toValue: sealedText("to_value").notNull(),
  reason: sealedText("reason").notNull(),
  taughtVersionId: text("taught_version_id").references(() => recipeVersions.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("corrections_jobId").on(t.jobId), index("corrections_taughtVersionId").on(t.taughtVersionId)]);

export const signOffs = sqliteTable("sign_offs", {
  /** One sign-off per job, tied to the exact draft. */
  jobId: text("job_id").primaryKey().references(() => jobs.id, { onDelete: "cascade" }),
  workspaceId: workspaceId(),
  draftId: text("draft_id").notNull().references(() => drafts.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

export const workEvents = sqliteTable("work_events", {
  id: id(),
  workspaceId: workspaceId(),
  jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  /** Empty when Asbuilt did it. */
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  text: sealedText("text").notNull(),
  createdAt: createdAt(),
}, (t) => [index("work_events_jobId_createdAt").on(t.jobId, t.createdAt)]);

// Requests from customers

export const requestStatus = ["open", "answered"] as const;
/** Whether Asbuilt has read a new request yet. */
export const sorting = ["waiting", "working", "done", "failed"] as const;
export const answeredBy = ["person", "asbuilt"] as const;
export const requestEvent = ["message", "sorted", "stopped", "assigned", "handoff", "note", "prepared", "held", "reply", "wrong", "failed"] as const;
export const routineStatus = ["proposed", "watching", "automatic"] as const;

export const teams = sqliteTable("teams", {
  id: id(),
  workspaceId: workspaceId(),
  name: text("name").notNull(),
  /** What this team deals with, in plain words. Used to sort work nobody has taught yet. */
  handles: sealedText("handles").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("teams_workspaceId_name").on(t.workspaceId, t.name)]);

export const teamMembers = sqliteTable("team_members", {
  teamId: text("team_id").notNull().references(() => teams.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.teamId, t.userId] }), index("team_members_userId").on(t.userId)]);

/** One shareable form for each workspace, and when Asbuilt must stop. */
export const forms = sqliteTable("forms", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  open: boolean("open").notNull().default(false),
  title: text("title").notNull(),
  intro: text("intro").notNull(),
  /** Any of these words stops Asbuilt, whatever Gemini thinks. */
  stopWords: sealedJson<string[]>("stop_words").notNull(),
  /** When to stop, in the lead's own words. */
  stopRule: sealedText("stop_rule").notNull(),
  stopTeamId: text("stop_team_id").references(() => teams.id, { onDelete: "set null" }),
  /** Turns off everything Asbuilt does alone, at once. */
  paused: boolean("paused").notNull().default(false),
  lastNumber: integer("last_number").notNull().default(0),
});

export type RouteStep = { teamId: string; why: string };
/** What Asbuilt learned from watching one request, waiting for a lead to check. */
export type RoutineDraft = { recipe: Recipe; sent: string; replay: string };

/** One kind of request: who deals with it, in which order, and how the answer is made. */
export const routines = sqliteTable("routines", {
  id: id(),
  workspaceId: workspaceId(),
  name: text("name").notNull(),
  guide: sealedText("guide").notNull(),
  route: sealedJson<RouteStep[]>("route").notNull(),
  draft: sealedJson<RoutineDraft>("draft"),
  recipeId: text("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
  status: text("status", { enum: routineStatus }).notNull(),
  /** How many requests in a row must match before it may act alone. */
  needed: integer("needed").notNull().default(5),
  /** Only requests after this count. It moves forward when the routine changes or gets something wrong. */
  countFrom: time("count_from").notNull().$defaultFn(now),
  permittedBy: text("permitted_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("routines_workspaceId").on(t.workspaceId)]);

export type Contact = { name: string; email: string; company: string; phone: string };
export type Sorted = { summary: string; urgent: boolean; stop: string; photo: string };

export const requests = sqliteTable("requests", {
  id: id(),
  workspaceId: workspaceId(),
  number: integer("number").notNull(),
  status: text("status", { enum: requestStatus }).notNull().default("open"),
  sorting: text("sorting", { enum: sorting }).notNull().default("waiting"),
  /** Set when a person must decide. Nothing is ever sent automatically after this. */
  stopped: boolean("stopped").notNull().default(false),
  teamId: text("team_id").references(() => teams.id, { onDelete: "set null" }),
  ownerId: text("owner_id").references(() => users.id, { onDelete: "set null" }),
  routineId: text("routine_id").references(() => routines.id, { onDelete: "set null" }),
  jobId: text("job_id").references(() => jobs.id, { onDelete: "set null" }),
  answeredBy: text("answered_by", { enum: answeredBy }),
  contact: sealedJson<Contact>("contact").notNull(),
  subject: sealedText("subject").notNull(),
  details: sealedJson<Sorted>("details"),
  createdAt: createdAt(),
  updatedAt: time("updated_at").notNull().$defaultFn(now),
}, (t) => [uniqueIndex("requests_workspaceId_number").on(t.workspaceId, t.number), index("requests_workspaceId_status_updatedAt").on(t.workspaceId, t.status, t.updatedAt), index("requests_unread").on(t.updatedAt).where(sql`${t.sorting} in ('waiting', 'working')`)]);

export const requestEvents = sqliteTable("request_events", {
  id: text("id").notNull().unique().$defaultFn(() => randomUUID()),
  /** Keeps events in the order they happened, even within one moment. */
  position: integer("position").primaryKey({ autoIncrement: true }),
  workspaceId: workspaceId(),
  requestId: text("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: requestEvent }).notNull(),
  /** Empty when Asbuilt or the customer did it. */
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  /** The team it happened in, or the team it was passed to. */
  teamId: text("team_id").references(() => teams.id, { onDelete: "set null" }),
  text: sealedText("text").notNull(),
  createdAt: createdAt(),
}, (t) => [index("request_events_requestId_position").on(t.requestId, t.position)]);

export const requestFiles = sqliteTable("request_files", {
  id: id(),
  workspaceId: workspaceId(),
  requestId: text("request_id").notNull().references(() => requests.id, { onDelete: "cascade" }),
  name: sealedText("name").notNull(),
  type: text("type").notNull(),
  content: sealedBytes("content").notNull(),
  createdAt: createdAt(),
}, (t) => [index("request_files_requestId").on(t.requestId)]);

/** Whether Asbuilt would have done what the people did. This record is how it earns permission. */
export const routineRuns = sqliteTable("routine_runs", {
  requestId: text("request_id").primaryKey().references(() => requests.id, { onDelete: "cascade" }),
  workspaceId: workspaceId(),
  routineId: text("routine_id").notNull().references(() => routines.id, { onDelete: "cascade" }),
  matched: boolean("matched").notNull(),
  /** True when Asbuilt did it alone, so it says nothing about whether people agree. */
  automatic: boolean("automatic").notNull(),
  actual: sealedJson<RouteStep[]>("actual").notNull(),
  differences: sealedJson<string[]>("differences").notNull(),
  createdAt: createdAt(),
}, (t) => [index("routine_runs_routineId_createdAt").on(t.routineId, t.createdAt)]);
