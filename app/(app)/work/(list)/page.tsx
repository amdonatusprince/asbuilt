import type { Metadata } from "next";
import Link from "next/link";
import { FilterTabs, SearchField } from "@/components/filters";
import { JobRow } from "@/components/job-row";
import { Empty, List } from "@/components/list";
import { Page, PageHeader } from "@/components/page";
import { Pager } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { hrefWith, pageParam, textParam } from "@/lib/params";
import { listJobs, PAGE_SIZE } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Work" };

export default async function Work({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const signedOff = textParam(params, "status") === "signed-off";
  const status = signedOff ? "signed-off" : undefined;
  const search = textParam(params, "search");
  const page = pageParam(params);
  const { rows, total } = await listJobs(user, { status: signedOff ? "signed_off" : "review", search, page });
  return (
    <Page>
      <PageHeader title="Work"><Button asChild><Link href="/work/new">New work</Link></Button></PageHeader>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <FilterTabs label="Status" tabs={[
          { href: hrefWith("/work", { search }), label: "To review", current: !signedOff },
          { href: hrefWith("/work", { status: "signed-off", search }), label: "Signed off", current: signedOff },
        ]} />
        <SearchField label="Search work" />
      </div>
      {rows.length ? <List label="Work">{rows.map((row) => <JobRow key={row.id} job={row} />)}</List> : (
        <Empty>
          <p>{search ? "No work matches this search." : signedOff ? "Nothing signed off yet." : "Nothing to review."}</p>
          {(search || page > 1) && <Button asChild variant="outline"><Link href={hrefWith("/work", { status })}>Show all work</Link></Button>}
        </Empty>
      )}
      <Pager path="/work" params={{ status, search }} page={page} total={total} pageSize={PAGE_SIZE} />
    </Page>
  );
}
