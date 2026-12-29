import { CheckIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { approveVersion, rejectVersion, restoreVersion } from "@/app/actions";
import { ActionButton } from "@/components/action-form";
import { Empty, List, ListRow } from "@/components/list";
import { Notice } from "@/components/notice";
import { Page, PageHeader, Section } from "@/components/page";
import { Pager } from "@/components/pager";
import { ProofGrid } from "@/components/proof-grid";
import { RecipeView } from "@/components/recipe-view";
import { Redline } from "@/components/redline";
import { SMALL_SAMPLE } from "@/lib/engine/prove";
import { pageParam } from "@/lib/params";
import { getVersion, PAGE_SIZE } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Recipe version" };

function Match({ version, match }: { version: string; match: boolean }) {
  const Icon = match ? CheckIcon : XIcon;
  return (
    <span className="flex items-center gap-1 sm:w-28">
      <Icon className="size-4" aria-hidden />{version}<span className="sr-only">{match ? "matches" : "does not match"}</span>
    </span>
  );
}

export default async function VersionPage({ params, searchParams }: {
  params: Promise<{ id: string; versionId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [user, { id, versionId }, query] = await Promise.all([requireUser(), params, searchParams]);
  const version = await getVersion(user, id, versionId);
  if (!version) notFound();
  const { proof, against, lesson, change } = version;
  const page = pageParam(query);
  const name = `Version ${version.number}`;
  const before = against ? `Version ${against.number}` : "";
  const lead = user.role === "lead";
  const now = version.recipe.fields.find((field) => field.key === change?.field);
  const was = against?.recipe.fields.find((field) => field.key === change?.field);
  const sourceName = (key: string) => version.recipe.sources.find((source) => source.key === key)?.name ?? "";
  // Work where the two versions differ comes first.
  const results = proof ? [...proof.results].sort((a, b) => Number(b.current !== b.proposed) - Number(a.current !== a.proposed)) : [];

  return (
    <Page>
      <PageHeader title={name} back={{ href: `/recipes/${id}`, label: version.name }}>
        {version.status === "ready" && lead && (
          <div className="flex flex-wrap gap-2">
            <ActionButton variant="outline" action={rejectVersion} fields={{ versionId }}>Reject version</ActionButton>
            <ActionButton action={approveVersion} fields={{ versionId }}>Approve version</ActionButton>
          </div>
        )}
        {version.status === "retired" && lead && <ActionButton action={restoreVersion} fields={{ versionId }}>Restore version</ActionButton>}
      </PageHeader>
      {version.status === "ready" && !lead && <Notice info>A lead engineer must approve this version.</Notice>}
      {proof && !proof.passes && <Notice info>Not used, because it gets {proof.broken} past {proof.broken === 1 ? "job" : "jobs"} wrong that {before.toLowerCase()} got right.</Notice>}
      {proof && proof.passes && proof.results.length > 0 && proof.results.length < SMALL_SAMPLE && <Notice info>Tested on only {proof.results.length} past {proof.results.length === 1 ? "job" : "jobs"}.</Notice>}
      {!proof || !now || !was ? <RecipeView recipe={version.recipe} /> : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_22rem] lg:gap-12">
          <div className="flex min-w-0 flex-col gap-8">
            <Section title={`Change to ${now.label}`}>
              {was.source !== now.source && <p className="text-lg font-bold"><Redline from={sourceName(was.source)} to={sourceName(now.source)} /></p>}
              {was.guide !== now.guide && (
                <dl className="flex flex-col gap-4">
                  {was.guide && <div><dt className="text-muted-foreground">Before</dt><dd className="break-words">{was.guide}</dd></div>}
                  <div className="bg-background p-4"><dt className="text-muted-foreground">Now</dt><dd className="text-lg break-words">{now.guide}</dd></div>
                </dl>
              )}
            </Section>
            {results.length ? (
              <>
                <Section title="Past work matched"><ProofGrid results={results} current={before} proposed={name} /></Section>
                <Section title="Past work">
                  <List label="Past work">
                    {results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((row) => (
                      <ListRow key={row.jobId} href={`/work/${row.jobId}`} title={row.reference} end={<><Match version={before} match={row.current} /><Match version={name} match={row.proposed} /></>} />
                    ))}
                  </List>
                  <Pager path={`/recipes/${id}/versions/${versionId}`} page={page} total={results.length} pageSize={PAGE_SIZE} />
                </Section>
              </>
            ) : <Empty>{now.kind === "written" ? "No past work can be compared, because long text is never worded the same twice." : "No past work is signed off yet, so this change is untested."}</Empty>}
          </div>
          {lesson && (
            <Section title="Reason">
              <q className="break-words">{lesson.reason}</q>
              <p className="text-muted-foreground">{lesson.by} on <Link className="text-foreground underline underline-offset-4" href={`/work/${lesson.jobId}`}>{lesson.reference}</Link></p>
            </Section>
          )}
        </div>
      )}
    </Page>
  );
}
