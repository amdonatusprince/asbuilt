import type { Metadata } from "next";
import { cancelInvite, changeRole } from "@/app/actions";
import { deleteTeam } from "@/app/request-actions";
import { ActionButton } from "@/components/action-form";
import { Empty, List, Row } from "@/components/list";
import { Page, PageHeader, Section } from "@/components/page";
import { Pager } from "@/components/pager";
import { InviteForm, RemoveMember, TeamDialog } from "@/components/team";
import { formatDate, ROLE_LABEL } from "@/lib/labels";
import { pageParam } from "@/lib/params";
import { listTeam, TEAM_PAGE_SIZE } from "@/lib/server/team";
import { requireUser } from "@/lib/server/session";
import { listTeams } from "@/lib/server/teams";

export const metadata: Metadata = { title: "Teams and people" };

function Person({ title, detail, role, children }: { title: string; detail?: string | null; role: string; children?: React.ReactNode }) {
  return (
    <Row className="flex-col justify-between sm:flex-row sm:items-center">
      <span className="flex min-w-0 flex-col">
        <span className="font-bold break-words">{title}</span>
        {detail && <span className="break-words text-muted-foreground">{detail}</span>}
      </span>
      <span className="flex shrink-0 flex-wrap items-center gap-2"><span className="mr-2">{role}</span>{children}</span>
    </Row>
  );
}

export default async function Team({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const page = pageParam(params);
  const [{ members, total, invites }, { teams, people }] = await Promise.all([listTeam(user, page), listTeams(user)]);
  const lead = user.role === "lead";
  return (
    <Page>
      <PageHeader title="Teams and people">{lead && teams.length > 0 && <TeamDialog people={people} />}</PageHeader>
      <Section title="Teams">
        {teams.length ? (
          <List label="Teams">
            {teams.map((team) => (
              <Row key={team.id} className="flex-col justify-between sm:flex-row sm:items-center">
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="font-bold break-words">{team.name}</span>
                  <span className="break-words text-muted-foreground">{team.handles}</span>
                  <span className="break-words">{people.filter((person) => team.members.includes(person.id)).map((person) => person.name).join(", ") || "Nobody yet"}</span>
                </span>
                {lead && (
                  <span className="flex shrink-0 gap-2">
                    <TeamDialog key={JSON.stringify(team)} team={team} people={people} />
                    <ActionButton variant="ghost" action={deleteTeam} fields={{ teamId: team.id }} aria-label={`Delete ${team.name}`}>Delete</ActionButton>
                  </span>
                )}
              </Row>
            ))}
          </List>
        ) : (
          <Empty>
            <p className="max-w-prose text-pretty">{lead ? "Add the teams that handle customer requests, in your own words. Asbuilt learns how work moves between them." : "A lead engineer hasn't added teams yet."}</p>
            {lead && <TeamDialog people={people} />}
          </Empty>
        )}
      </Section>
      {lead && <Section title="Invite someone"><InviteForm /></Section>}
      {invites.length > 0 && (
        <Section title="Open invites">
          <List label="Open invites">
            {invites.map((invite) => (
              <Person key={invite.id} title={invite.email} detail={invite.expiresAt > new Date() ? `Expires ${formatDate(invite.expiresAt)}` : "Expired"} role={ROLE_LABEL[invite.role]}>
                {lead && <ActionButton variant="ghost" action={cancelInvite} fields={{ inviteId: invite.id }} aria-label={`Cancel invite for ${invite.email}`}>Cancel</ActionButton>}
              </Person>
            ))}
          </List>
        </Section>
      )}
      <Section title="People">
        <List label="Members">
          {members.map((member) => (
            <Person key={member.id} title={member.id === user.id ? `${member.name} (you)` : member.name} detail={member.email} role={ROLE_LABEL[member.role]}>
              {lead && member.id !== user.id && (
                <>
                  <ActionButton variant="outline" action={changeRole} fields={{ memberId: member.id, role: member.role === "lead" ? "engineer" : "lead" }}>
                    {member.role === "lead" ? "Make engineer" : "Make lead engineer"}
                  </ActionButton>
                  <RemoveMember id={member.id} name={member.name} />
                </>
              )}
            </Person>
          ))}
        </List>
        <Pager path="/team" page={page} total={total} pageSize={TEAM_PAGE_SIZE} />
      </Section>
    </Page>
  );
}
