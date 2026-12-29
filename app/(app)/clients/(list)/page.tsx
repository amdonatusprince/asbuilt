import type { Metadata } from "next";
import Link from "next/link";
import { SearchField } from "@/components/filters";
import { Empty, List, ListRow } from "@/components/list";
import { Page, PageHeader } from "@/components/page";
import { Pager } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { pageParam, textParam } from "@/lib/params";
import { listClients, PAGE_SIZE } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Clients" };

export default async function Clients({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const search = textParam(params, "search");
  const page = pageParam(params);
  const { rows, total } = await listClients(user, { search, page });
  return (
    <Page>
      <PageHeader title="Clients" />
      <div className="flex"><SearchField label="Search clients" /></div>
      {rows.length ? (
        <List label="Clients">
          {rows.map((client) => <ListRow key={client.id} href={`/clients/${client.id}`} title={client.name} />)}
        </List>
      ) : (
        <Empty>
          <p>{search ? "No clients match this search." : "Clients appear here when you add work."}</p>
          {(search || page > 1) && <Button asChild variant="outline"><Link href="/clients">Show all clients</Link></Button>}
        </Empty>
      )}
      <Pager path="/clients" params={{ search }} page={page} total={total} pageSize={PAGE_SIZE} />
    </Page>
  );
}
