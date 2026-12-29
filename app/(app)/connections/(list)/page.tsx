import type { Metadata } from "next";
import Link from "next/link";
import { AppLogo } from "@/components/app-logo";
import { FilterSelect, FilterTabs, SearchField } from "@/components/filters";
import { Empty, List, ListRow } from "@/components/list";
import { Notice } from "@/components/notice";
import { Page, PageHeader } from "@/components/page";
import { Pager } from "@/components/pager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { hrefWith, pageParam, textParam } from "@/lib/params";
import { ConnectionError, listAccounts, listApps } from "@/lib/server/composio";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Apps" };
const PAGE_SIZE = 20;

export default async function Connections({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const search = textParam(params, "search");
  const category = textParam(params, "category");
  const show = textParam(params, "show") === "connected" ? "connected" : undefined;

  const loaded = await Promise.all([listApps(), listAccounts(user.workspaceId)]).catch((error: unknown) => {
    if (error instanceof ConnectionError) return error;
    throw error;
  });
  if (loaded instanceof ConnectionError) {
    return <Page><PageHeader title="Apps" /><Notice>{loaded.message}</Notice></Page>;
  }

  const [apps, accounts] = loaded;
  const connected = new Set(accounts.filter((row) => row.status === "ACTIVE").map((row) => row.app));
  const broken = new Set(accounts.filter((row) => row.status !== "ACTIVE" && !connected.has(row.app)).map((row) => row.app));
  const words = search.toLowerCase();
  const found = apps.filter((app) =>
    (!show || connected.has(app.slug) || broken.has(app.slug)) &&
    (!category || app.categories.includes(category)) &&
    (!words || app.name.toLowerCase().includes(words) || app.slug.toLowerCase().includes(words) || app.description.toLowerCase().includes(words)),
  );
  // An app whose name matches is what the person is looking for.
  if (words) found.sort((a, b) => Number(b.name.toLowerCase().includes(words)) - Number(a.name.toLowerCase().includes(words)));
  const page = Math.min(pageParam(params), Math.max(1, Math.ceil(found.length / PAGE_SIZE)));
  const categories = [...new Set(apps.flatMap((app) => app.categories))].sort();

  return (
    <Page>
      <PageHeader title="Apps" />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <FilterTabs label="Apps" tabs={[
          { href: hrefWith("/connections", { search, category }), label: `All ${apps.length} apps`, current: !show },
          { href: hrefWith("/connections", { show: "connected", search, category }), label: "Connected", current: !!show },
        ]} />
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row">
          <FilterSelect label="Category" name="category" all="All categories" options={categories} />
          <SearchField label="Search apps" />
        </div>
      </div>
      {found.length ? (
        <List label="Apps">
          {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((app) => (
            <ListRow
              key={app.slug}
              href={`/connections/${app.slug}`}
              logo={<AppLogo src={app.logo} name={app.name} />}
              title={app.name}
              detail={<span className="line-clamp-1">{app.description}</span>}
              end={broken.has(app.slug) ? <Badge>Reconnect</Badge> : connected.has(app.slug) ? "Connected" : <span className="text-muted-foreground">{app.tools} {app.tools === 1 ? "tool" : "tools"}</span>}
            />
          ))}
        </List>
      ) : (
        <Empty>
          <p>{show && !search && !category ? "No apps connected yet." : "No apps match."}</p>
          <Button asChild variant="outline"><Link href="/connections">Show all apps</Link></Button>
        </Empty>
      )}
      <Pager path="/connections" params={{ show, search, category }} page={page} total={found.length} pageSize={PAGE_SIZE} />
    </Page>
  );
}
