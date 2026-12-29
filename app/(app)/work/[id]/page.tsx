import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signOffWork } from "@/app/actions";
import { ActionButton } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { CorrectValue } from "@/components/correct-value";
import { List, Row } from "@/components/list";
import { Notice } from "@/components/notice";
import { Page, PageHeader, Section, Sheet } from "@/components/page";
import { Redline } from "@/components/redline";
import { Button } from "@/components/ui/button";
import { finish, others, show } from "@/lib/engine/work";
import { formatDate } from "@/lib/labels";
import { getJob } from "@/lib/server/queries";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Work" };
const SHORT = 40;

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const job = await getJob(user, id);
  if (!job) notFound();
  const { draft } = job;
  const { recipe, readings, values } = draft;
  const open = job.status === "review";
  const names = new Map(recipe.sources.map((source) => [source.key, source.name]));
  const proposed = job.corrections.find((row) => row.versionStatus === "ready");
  const finished = finish(recipe, values);
  const missing = recipe.fields.filter((field) => !values[field.key]).length;
  const recent = job.events.slice(0, 5);
  const earlier = job.events.slice(5);

  const event = (row: (typeof job.events)[number]) => (
    <li key={row.id} className="flex justify-between gap-4">
      <span className="min-w-0 break-words">{row.text}<span className="block text-muted-foreground">{row.by ?? "Asbuilt"}</span></span>
      <span className="shrink-0 text-muted-foreground">{formatDate(row.createdAt)}</span>
    </li>
  );

  return (
    <Page>
      <PageHeader title={job.title} back={{ href: open ? "/work" : "/work?status=signed-off", label: "Work" }} />
      {proposed && (
        <Notice info action={<Button asChild variant="outline"><Link href={`/recipes/${job.recipe.id}/versions/${proposed.versionId}`}>Review recipe change</Link></Button>}>
          Your change could improve the next job.
        </Notice>
      )}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="flex min-w-0 flex-col gap-8">
          <Section title="Values">
            <List label="Values">
              {recipe.fields.map((field) => {
                const value = values[field.key];
                const correction = job.corrections.find((row) => row.field === field.key);
                const differs = others(recipe, readings, field, value?.value);
                const from = value?.by === "person" ? "Set by a person" : value?.by === "source" ? names.get(value.source!) : value?.by === "gemini" ? "Written by Gemini" : value ? field.formula : "";
                const redline = value && correction?.from && correction.from !== value.value && correction.from.length <= SHORT && value.value.length <= SHORT;
                return (
                  <Row key={field.key} className="items-start justify-between gap-x-4">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-muted-foreground">{field.label}</span>
                      {value
                        ? <span className="text-lg font-bold break-words whitespace-pre-wrap">{redline ? <Redline from={show(field.kind, correction.from)} to={show(field.kind, value.value)} /> : show(field.kind, value.value)}</span>
                        : <span className="font-bold text-mark">Not found</span>}
                      {from && <span className="break-words text-muted-foreground">{from}{value?.quote && value.quote !== value.value && <>: <q>{value.quote}</q></>}{value?.sum && <>, adjusted by the recipe to {value.sum}</>}</span>}
                      {open && !draft.fixes[field.key] && differs.map((row) => <span key={row.source} className="break-words text-mark">{row.name} says {show(field.kind, row.value)}</span>)}
                      {correction && <span className="break-words">Changed because <q>{correction.reason}</q></span>}
                    </div>
                    {open && field.kind !== "formula" && (
                      <CorrectValue key={draft.id} jobId={job.id} draftId={draft.id} field={{ key: field.key, label: field.label, kind: field.kind }} value={value?.value ?? ""} others={differs.map(({ source, name, value }) => ({ source, name, value: show(field.kind, value) }))} />
                    )}
                  </Row>
                );
              })}
            </List>
          </Section>
          <Section title="Sources">
            <List label="Sources">
              {job.evidence.map((row) => (
                <Row key={row.source} className="flex-col justify-center gap-0">
                  <details className="min-w-0">
                    <summary className="min-h-10 cursor-pointer content-center font-bold break-words">{names.get(row.source) ?? row.source}<span className="ml-3 font-normal text-muted-foreground">{row.origin}</span></summary>
                    <p className="max-h-96 overflow-y-auto pt-2 break-words whitespace-pre-wrap" tabIndex={0}>{row.text}</p>
                  </details>
                </Row>
              ))}
            </List>
          </Section>
        </div>
        <div className="contents gap-8 lg:sticky lg:top-8 lg:flex lg:min-w-0 lg:flex-col lg:self-start">
          <div className="min-w-0 max-lg:order-first">
          <Section title="Finished work">
            <Sheet>
              {finished ? <p className="break-words whitespace-pre-wrap">{finished}</p> : <p className="text-muted-foreground">This recipe has no text for the finished work.</p>}
              <div className="flex flex-wrap gap-2">
                {open && <ActionButton action={signOffWork} fields={{ jobId: job.id, draftId: draft.id }} disabled={missing > 0}>Sign off work</ActionButton>}
                {finished && <CopyButton text={finished} />}
              </div>
              {open && missing > 0 && <p className="text-mark">{missing === 1 ? "1 value is" : `${missing} values are`} missing.</p>}
            </Sheet>
          </Section>
          </div>
          <Section title="Details">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-muted-foreground">Reference</dt><dd>{job.reference}</dd>
              <dt className="text-muted-foreground">Client</dt><dd className="min-w-0 break-words"><Link className="underline underline-offset-4" href={`/clients/${job.client.id}`}>{job.client.name}</Link></dd>
              <dt className="text-muted-foreground">Recipe</dt><dd className="min-w-0 break-words"><Link className="underline underline-offset-4" href={`/recipes/${job.recipe.id}/versions/${draft.versionId}`}>{job.recipe.name}, version {draft.version}</Link></dd>
            </dl>
          </Section>
          <Section title="Activity">
            <ul className="flex flex-col gap-3">{recent.map(event)}</ul>
            {earlier.length > 0 && (
              <details>
                <summary className="flex h-11 cursor-pointer items-center font-bold">Show more</summary>
                <ul className="flex flex-col gap-3">{earlier.map(event)}</ul>
              </details>
            )}
          </Section>
        </div>
      </div>
    </Page>
  );
}
