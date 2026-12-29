import "server-only";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import { db, type Queryable } from "@/db";
import { seal } from "@/db/sealed";
import * as s from "@/db/schema";
import { UserError } from "./errors";
import type { CurrentUser } from "./session";
import { record, requireLead } from "./work";

export const MAX_TEAMS = 30;
const gone = () => new UserError("This is no longer available.");

export const teamsOf = (workspaceId: string, q: Queryable = db) =>
  q.select({ id: s.teams.id, name: s.teams.name, handles: s.teams.handles }).from(s.teams).where(eq(s.teams.workspaceId, workspaceId)).orderBy(asc(s.teams.name));

/** Every team with its people, and everyone who could join one. */
export async function listTeams(user: CurrentUser) {
  const [teams, members, people] = await Promise.all([
    teamsOf(user.workspaceId),
    db.select({ teamId: s.teamMembers.teamId, userId: s.teamMembers.userId }).from(s.teamMembers).innerJoin(s.teams, eq(s.teams.id, s.teamMembers.teamId)).where(eq(s.teams.workspaceId, user.workspaceId)),
    db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(and(eq(s.users.workspaceId, user.workspaceId), isNotNull(s.users.email))).orderBy(asc(s.users.name)).limit(500),
  ]);
  return { people, teams: teams.map((team) => ({ ...team, members: members.filter((row) => row.teamId === team.id).map((row) => row.userId) })) };
}

export async function saveTeam(user: CurrentUser, input: { teamId?: string; name: string; handles: string; members: string[] }) {
  requireLead(user);
  const { workspaceId } = user;
  return db.transaction(async (tx) => {

    const teams = await teamsOf(workspaceId, tx);
    if (input.teamId && !teams.some((team) => team.id === input.teamId)) throw gone();
    if (teams.some((team) => team.id !== input.teamId && team.name.toLowerCase() === input.name.toLowerCase())) throw new UserError(`There is already a team called ${input.name}.`);
    if (!input.teamId && teams.length >= MAX_TEAMS) throw new UserError(`A workspace can have ${MAX_TEAMS} teams.`);
    const values = { name: input.name, handles: seal(workspaceId, input.handles) };
    const [team] = input.teamId
      ? await tx.update(s.teams).set(values).where(eq(s.teams.id, input.teamId)).returning({ id: s.teams.id })
      : await tx.insert(s.teams).values({ workspaceId, ...values }).returning({ id: s.teams.id });
    const people = input.members.length
      ? await tx.select({ id: s.users.id }).from(s.users).where(and(inArray(s.users.id, input.members), eq(s.users.workspaceId, workspaceId), isNotNull(s.users.email))) : [];
    await tx.delete(s.teamMembers).where(eq(s.teamMembers.teamId, team.id));
    if (people.length) await tx.insert(s.teamMembers).values(people.map((person) => ({ teamId: team.id, userId: person.id })));
    await record(tx, user, "team.save", team.id);
    return input.teamId ? "Team saved." : `${input.name} added.`;
  });
}

/** A team that requests still depend on can't disappear. */
export async function deleteTeam(user: CurrentUser, teamId: string) {
  requireLead(user);
  const { workspaceId } = user;
  return db.transaction(async (tx) => {
    const [team] = await tx.select().from(s.teams).where(and(eq(s.teams.id, teamId), eq(s.teams.workspaceId, workspaceId)));
    if (!team) throw gone();
    const [open] = await tx.select({ id: s.requests.id }).from(s.requests).where(and(eq(s.requests.teamId, teamId), eq(s.requests.status, "open"))).limit(1);
    if (open) throw new UserError(`${team.name} still has open requests. Pass them on first.`);
    const [form] = await tx.select({ team: s.forms.stopTeamId }).from(s.forms).where(eq(s.forms.workspaceId, workspaceId));
    if (form?.team === teamId) throw new UserError(`${team.name} takes the requests Asbuilt stops on. Choose another team for that first.`);
    const routines = await tx.select({ name: s.routines.name, route: s.routines.route }).from(s.routines).where(eq(s.routines.workspaceId, workspaceId));
    const used = routines.find((routine) => routine.route.some((step) => step.teamId === teamId));
    if (used) throw new UserError(`${team.name} is part of the routine ${used.name}. Delete the routine first.`);
    await tx.delete(s.teams).where(eq(s.teams.id, teamId));
    await record(tx, user, "team.delete", teamId);
    return `${team.name} deleted.`;
  });
}
