import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { disconnectApp } from "@/app/actions";
import { ActionButton } from "@/components/action-form";
import { AppLogo } from "@/components/app-logo";
import { ConnectForm } from "@/components/connect-form";
import { FilterTabs, SearchField } from "@/components/filters";
import { Empty, List, Row } from "@/components/list";
import { Notice } from "@/components/notice";
import { Page, PageHeader, Section } from "@/components/page";
import { Pager } from "@/components/pager";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/labels";
import { hrefWith, pageParam, textParam } from "@/lib/params";
import { ConnectionError, getApp, isAppSlug, listAccounts, listTools } from "@/lib/server/composio";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "App" };
const PAGE_SIZE = 20;

export default async function AppPage({ params, searchParams }: { params: Promise<{ app: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, { app: slug }, query] = await Promise.all([requireUser(), params, searchParams]);
  if (!isAppSlug(slug)) notFound();
  const back = { href: "/connections", label: "Apps" };
  const loaded = await Promise.all([getApp(slug), listTools(slug), listAccounts(user.workspaceId, slug)]).catch((error: unknown) => {
    if (error instanceof ConnectionError) return error;
    throw error;
  });
  if (loaded instanceof ConnectionError) {
    return <Page><PageHeader title="App" back={back} /><Notice>{loaded.message}</Notice></Page>;
  }

  const [app, tools, accounts] = loaded;
  const lead = user.role === "lead";
  const search = textParam(query, "search");
  const method = app.methods.find((row) => row.mode === textParam(query, "method")) ?? app.methods[0];
  const words = search.toLowerCase();
  const found = words ? tools.filter((tool) => `${tool.name} ${tool.slug} ${tool.description}`.toLowerCase().includes(words)) : tools;
  const page = Math.min(pageParam(query), Math.max(1, Math.ceil(found.length / PAGE_SIZE)));
  const path = `/connections/${slug}`;

  return (
    <Page>
      <PageHeader title={app.name} back={back}><AppLogo src={app.logo} name={app.name} large /></PageHeader>
      <p className="max-w-[65ch] text-pretty">{app.description}</p>
      {accounts.length > 0 && (
        <Section title="Accounts">
          <List label="Accounts">
            {accounts.map((account) => (
              <Row key={account.id} className="flex-wrap items-center justify-between">
                <span className="flex items-center gap-3">Connected {formatDate(account.createdAt)}{account.status !== "ACTIVE" && <Badge>Reconnect</Badge>}</span>
                {lead && <ActionButton variant="outline" action={disconnectApp} fields={{ accountId: account.id }}>Disconnect</ActionButton>}
              </Row>
            ))}
          </List>
        </Section>
      )}
      {!method ? <Notice info>This app works without an account.</Notice> : !lead ? <Notice info>A lead engineer can connect this app.</Notice> : (
        <Section title="Connect">
          {app.methods.length > 1 && (
            <FilterTabs label="Way to connect" tabs={app.methods.map((row) => ({ href: hrefWith(path, { method: row.mode, search }), label: row.label, current: row.mode === method.mode }))} />
          )}
          <ConnectForm key={method.mode} app={slug} name={app.name} method={method} again={accounts.some((row) => row.status === "ACTIVE")} />
          {method.fields.length > 0 && app.guide?.startsWith("https://") && (
            <a href={app.guide} target="_blank" rel="noreferrer" className="flex h-11 items-center self-start underline underline-offset-4">Where to find these details</a>
          )}
        </Section>
      )}
      <Section title={`Tools (${tools.length})`}>
        <SearchField label="Search tools" />
        {found.length ? (
          <List label="Tools">
            {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((tool) => (
              <Row key={tool.slug} className="flex-col justify-center gap-0">
                <span className="font-bold break-words">{tool.name}</span>
                <span className="line-clamp-2 break-words text-muted-foreground">{tool.description}</span>
              </Row>
            ))}
          </List>
        ) : <Empty>{search ? "No tools match this search." : "This app has no tools yet."}</Empty>}
        <Pager path={path} params={{ search, method: textParam(query, "method") }} page={page} total={found.length} pageSize={PAGE_SIZE} />
      </Section>
    </Page>
  );
}
