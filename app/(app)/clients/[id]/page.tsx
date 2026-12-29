import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Empty, List } from "@/components/list";
import { Page, PageHeader, Section } from "@/components/page";
import { Pager } from "@/components/pager";
import { JobRow } from "@/components/job-row";
import { pageParam } from "@/lib/params";
import { getClient, listJobs, PAGE_SIZE } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  const client = await getClient(user, id);
  if (!client) notFound();
  const page = pageParam(query);
  const { rows, total } = await listJobs(user, { clientId: id, page });
  return (
    <Page>
      <PageHeader title={client.name} back={{ href: "/clients", label: "Clients" }} />
      <Section title="Work">
        {rows.length ? <List label="Work">{rows.map((row) => <JobRow key={row.id} job={row} showClient={false} />)}</List> : <Empty>No work yet.</Empty>}
        <Pager path={`/clients/${id}`} page={page} total={total} pageSize={PAGE_SIZE} />
      </Section>
    </Page>
  );
}
