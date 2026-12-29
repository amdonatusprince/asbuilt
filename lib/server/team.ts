import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, gt, isNotNull, ne } from "drizzle-orm";
import { db, type Tx } from "@/db";
import * as s from "@/db/schema";
import { ROLE_LABEL } from "@/lib/labels";
import { env } from "./env";
import { UserError } from "./errors";
import { sendMail } from "./mail";
import { limit } from "./rate-limit";
import { keyedHash, type CurrentUser } from "./session";
import { record, requireLead } from "./work";

type Role = CurrentUser["role"];
const DAYS = 7;
export const MAX_INVITES = 50;
export const TEAM_PAGE_SIZE = 10;
export const INVITE_GONE = "This invite no longer works. Ask for a new one.";
const gone = () => new UserError("This is no longer available.");
const hashInvite = (token: string) => keyedHash(`invite:${token}`);

/** One change to a team at a time, checked against the lead's role now, not when the page loaded. */
async function asLead<T>(user: CurrentUser, run: (tx: Tx) => Promise<T>) {
  requireLead(user);
  return db.transaction(async (tx) => {
    await tx.select({ id: s.workspaces.id }).from(s.workspaces).where(eq(s.workspaces.id, user.workspaceId));
    const [me] = await tx.select({ role: s.users.role }).from(s.users).where(and(eq(s.users.id, user.id), isNotNull(s.users.email)));
    if (me?.role !== "lead") throw new UserError("Only a lead engineer can do this.");
    return run(tx);
  });
}

export async function listTeam(user: CurrentUser, page: number) {
  const where = and(eq(s.users.workspaceId, user.workspaceId), isNotNull(s.users.email));
  const [members, [{ total }], invites] = await Promise.all([
    db.select({ id: s.users.id, name: s.users.name, email: s.users.email, role: s.users.role }).from(s.users).where(where)
      .orderBy(asc(s.users.name), s.users.id).limit(TEAM_PAGE_SIZE).offset((page - 1) * TEAM_PAGE_SIZE),
    db.select({ total: count() }).from(s.users).where(where),
    db.select({ id: s.invites.id, email: s.invites.email, role: s.invites.role, expiresAt: s.invites.expiresAt }).from(s.invites)
      .where(eq(s.invites.workspaceId, user.workspaceId)).orderBy(desc(s.invites.createdAt)).limit(MAX_INVITES),
  ]);
  return { members, total, invites };
}

/** Inviting the same person again replaces the old link. */
export async function invite(user: CurrentUser, input: { email: string; role: Role }) {
  requireLead(user);
  await limit(`invite:${user.workspaceId}`, 30, 3600);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashInvite(token);
  await asLead(user, async (tx) => {
    const [member] = await tx.select({ id: s.users.id }).from(s.users).where(and(eq(s.users.workspaceId, user.workspaceId), eq(s.users.email, input.email)));
    if (member) throw new UserError("This person is already in the workspace.");
    const [{ open }] = await tx.select({ open: count() }).from(s.invites).where(and(eq(s.invites.workspaceId, user.workspaceId), ne(s.invites.email, input.email)));
    if (open >= MAX_INVITES) throw new UserError("Cancel an open invite first.");
    const values = { role: input.role, tokenHash, expiresAt: new Date(Date.now() + DAYS * 86_400_000) };
    const [row] = await tx.insert(s.invites).values({ workspaceId: user.workspaceId, email: input.email, ...values })
      .onConflictDoUpdate({ target: [s.invites.workspaceId, s.invites.email], set: values }).returning({ id: s.invites.id });
    await record(tx, user, "member.invite", row.id);
  });
  try {
    await sendMail({
      to: input.email, subject: "You're invited to an Asbuilt workspace",
      text: `${user.name} invited you to join ${user.workspaceName} on Asbuilt as ${ROLE_LABEL[input.role].toLowerCase()}.\n\nJoin: ${env.APP_URL}/join/${token}\n\nThe link works for ${DAYS} days. If you don't know this person, ignore this email.`,
    });
  } catch (error) {
    // Nobody has the link, so the invite is of no use.
    await db.delete(s.invites).where(eq(s.invites.tokenHash, tokenHash));
    throw error;
  }
  return "Invite sent.";
}

export async function cancelInvite(user: CurrentUser, inviteId: string) {
  return asLead(user, async (tx) => {
    const [row] = await tx.delete(s.invites).where(and(eq(s.invites.id, inviteId), eq(s.invites.workspaceId, user.workspaceId))).returning({ id: s.invites.id });
    if (!row) throw gone();
    await record(tx, user, "member.invite.cancel", inviteId);
    return "Invite canceled.";
  });
}

const openInvite = (token: string) => and(eq(s.invites.tokenHash, hashInvite(token)), gt(s.invites.expiresAt, new Date()));

export async function getInvite(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const [row] = await db.select({ email: s.invites.email, workspace: s.workspaces.name }).from(s.invites)
    .innerJoin(s.workspaces, eq(s.workspaces.id, s.invites.workspaceId)).where(openInvite(token));
  return row ?? null;
}

/** The link came by email, so opening it proves the address. */
export async function acceptInvite(token: string, name: string, passwordHash: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(s.invites).where(openInvite(token)).returning();
    if (!row) throw new UserError(INVITE_GONE);
    const [user] = await tx.insert(s.users).values({ workspaceId: row.workspaceId, name, email: row.email, passwordHash, role: row.role })
      .onConflictDoNothing({ target: s.users.email }).returning({ id: s.users.id });
    if (!user) throw new UserError("This email already belongs to a workspace.");
    await tx.insert(s.auditLog).values({ workspaceId: row.workspaceId, userId: user.id, action: "member.join", targetId: user.id });
    return user.id;
  });
}

async function other(tx: Tx, user: CurrentUser, memberId: string) {
  // The person acting always stays a lead, so a workspace is never left without one.
  if (memberId === user.id) throw new UserError("Ask another lead engineer to change your access.");
  const [row] = await tx.select().from(s.users).where(and(eq(s.users.id, memberId), eq(s.users.workspaceId, user.workspaceId), isNotNull(s.users.email)));
  if (!row) throw gone();
  return row;
}

export async function changeRole(user: CurrentUser, input: { memberId: string; role: Role }) {
  return asLead(user, async (tx) => {
    const member = await other(tx, user, input.memberId);
    await tx.update(s.users).set({ role: input.role }).where(eq(s.users.id, member.id));
    await record(tx, user, `member.role.${input.role}`, member.id);
    return `${member.name} is now ${input.role === "lead" ? "a lead engineer" : "an engineer"}.`;
  });
}

/** Keeps the name on past work, and ends access at once. */
export async function removeMember(user: CurrentUser, memberId: string) {
  return asLead(user, async (tx) => {
    const member = await other(tx, user, memberId);
    await tx.update(s.users).set({ email: null, passwordHash: null }).where(eq(s.users.id, member.id));
    await tx.delete(s.sessions).where(eq(s.sessions.userId, member.id));
    await record(tx, user, "member.remove", member.id);
    return `${member.name} removed.`;
  });
}

/** Signs out every device, in case someone else knew the old password. */
export async function setPassword(userId: string, email: string, passwordHash: string) {
  await db.transaction(async (tx) => {
    const [user] = await tx.update(s.users).set({ passwordHash }).where(and(eq(s.users.id, userId), eq(s.users.email, email))).returning();
    if (!user) throw gone();
    await tx.delete(s.sessions).where(eq(s.sessions.userId, userId));
    await tx.insert(s.auditLog).values({ workspaceId: user.workspaceId, userId, action: "password.reset", targetId: userId });
  });
}
