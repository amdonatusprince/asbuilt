import type { Metadata } from "next";
import Link from "next/link";
import { FilterSelect, FilterTabs, SearchField } from "@/components/filters";
import { Empty, List, ListRow } from "@/components/list";
import { Live } from "@/components/live";
import { Notice } from "@/components/notice";
import { Page, PageHeader } from "@/components/page";
import { Pager } from "@/components/pager";
import { Time } from "@/components/time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { hrefWith, pageParam, textParam } from "@/lib/params";
import { getForm } from "@/lib/server/forms";
import { PAGE_SIZE } from "@/lib/server/queries";
import { listRequests, pulse } from "@/lib/server/requests";
import { waitingRoutines } from "@/lib/server/routines";
import { requireUser } from "@/lib/server/session";
import { teamsOf } from "@/lib/server/teams";

export const metadata: Metadata = { title: "Requests" };

export default async function Requests({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const answered = textParam(params, "status") === "answered";
  const status = answered ? "answered" : undefined;
  const search = textParam(params, "search");
  const team = textParam(params, "team");
  const page = pageParam(params);
  const [version, { rows, total }, form, teams, waiting] = await Promise.all([
    pulse(user), listRequests(user, { status: answered ? "answered" : "open", team, search, page }), getForm(user), teamsOf(user.workspaceId), waitingRoutines(user),
  ]);
  const lead = user.role === "lead";
  const filtered = search || team || page > 1;
  // The first steps are shown until they are done, then never again.
  const steps = lead ? [
    { done: teams.length > 0, title: "Add your teams", text: "Asbuilt needs to know who can handle what.", href: "/team", label: "Add teams" },
    { done: !!form?.open, title: "Open your form", text: "Customers write to you through one link you can share anywhere.", href: "/contact-form", label: "Set up form" },
  ] : [];
  const setup = steps.some((step) => !step.done) && !total && !filtered && !answered;
  return (
    <Page>
      <Live version={version} />
      <PageHeader title="Requests">{form && <Button asChild variant="outline"><Link href="/contact-form">Share form</Link></Button>}</PageHeader>
      {waiting > 0 && lead && (
        <Notice info action={<Button asChild variant="outline"><Link href="/routines">{waiting === 1 ? "Check routine" : "Check routines"}</Link></Button>}>
          Asbuilt learned {waiting === 1 ? "a routine" : `${waiting} routines`} from your team.
        </Notice>
      )}
      {setup ? (
        <List label="First steps">
          {steps.map((step) => (
            <li key={step.href} className="flex flex-col justify-between gap-4 bg-background p-6 sm:flex-row sm:items-center">
              <span className="flex flex-col gap-1"><span className="text-lg font-bold">{step.title}</span><span className="text-muted-foreground">{step.text}</span></span>
              {step.done ? <span>Done</span> : <Button asChild className="self-start sm:self-center"><Link href={step.href}>{step.label}</Link></Button>}
            </li>
          ))}
        </List>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <FilterTabs label="Status" tabs={[
              { href: hrefWith("/requests", { search, team }), label: "Open", current: !answered },
              { href: hrefWith("/requests", { status: "answered", search, team }), label: "Answered", current: answered },
            ]} />
            <SearchField label="Search requests" />
            {teams.length > 1 && <FilterSelect label="Team" name="team" all="All teams" options={teams.map((row) => row.name)} />}
          </div>
          {rows.length ? (
            <List label="Requests">
              {rows.map((row) => (
                <ListRow key={row.id} href={`/requests/${row.id}`} title={row.subject}
                  detail={<span className="flex flex-wrap gap-x-4"><span>REQ-{row.number}</span><span>{row.contact.company || row.contact.name}</span>{row.team && <span>{row.team}</span>}{row.owner && <span>{row.owner}</span>}</span>}
                  end={<>
                    {row.stopped && !answered ? <Badge>Needs a person now</Badge> : row.sorting === "failed" && !answered ? <Badge>Not read</Badge> : row.sorting !== "done" ? <span>Reading</span> : answered && <span>{row.answeredBy === "asbuilt" ? "By Asbuilt" : "By your team"}</span>}
                    <span className="sm:w-32 sm:text-right"><Time at={row.createdAt} /></span>
                  </>} />
              ))}
            </List>
          ) : (
            <Empty>
              <p>{filtered ? "No requests match." : answered ? "Nothing answered yet." : "No open requests. New ones appear here by themselves."}</p>
              {filtered ? <Button asChild variant="outline"><Link href={hrefWith("/requests", { status })}>Show all requests</Link></Button> : !answered && form && <Button asChild variant="outline"><Link href="/contact-form">Share form</Link></Button>}
            </Empty>
          )}
          <Pager path="/requests" params={{ status, search, team }} page={page} total={total} pageSize={PAGE_SIZE} />
        </>
      )}
    </Page>
  );
}
