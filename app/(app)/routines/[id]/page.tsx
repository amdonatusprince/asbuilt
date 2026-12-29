import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteRoutine, permitRoutine, useRoute as adoptRoute } from "@/app/request-actions";
import { ActionButton } from "@/components/action-form";
import { Empty, List, ListRow } from "@/components/list";
import { Live } from "@/components/live";
import { Notice } from "@/components/notice";
import { Page, PageHeader, Section, Sheet } from "@/components/page";
import { RecipeView } from "@/components/recipe-view";
import { RecordBar } from "@/components/record";
import { AcceptRoutine, DeleteRoutine, EditRoutine } from "@/components/routine-form";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { pulse } from "@/lib/server/requests";
import { getRoutine, NEEDED } from "@/lib/server/routines";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Routine" };

export default async function RoutinePage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const [version, routine] = await Promise.all([pulse(user), getRoutine(user, id)]);
  if (!routine) notFound();
  const lead = user.role === "lead";
  const proposed = routine.status === "proposed";
  const ready = routine.row >= routine.needed;
  const form = { routine: { id, name: routine.name, guide: routine.guide, needed: routine.needed }, choices: NEEDED };

  const route = (
    <Section title="Who handles it, in order">
      <ol className="flex flex-col gap-0.5">
        {routine.steps.map((step, index) => (
          <li key={index} className="flex gap-4 bg-background px-4 py-3">
            <span className="w-4 shrink-0 text-muted-foreground tabular-nums">{index + 1}</span>
            <span className="flex min-w-0 flex-col"><span className="font-bold break-words">{step.team}</span>{step.why && <span className="break-words text-muted-foreground">{step.why}</span>}</span>
          </li>
        ))}
      </ol>
      {lead && routine.otherRoute && (
        <Notice info action={<ActionButton action={adoptRoute} fields={{ routineId: id, requestId: routine.otherRoute.requestId }} variant="outline">Use this order</ActionButton>}>
          Last time your team went {routine.otherRoute.teams.join(", then ")}.
        </Notice>
      )}
    </Section>
  );

  return (
    <Page>
      <Live version={version} />
      <PageHeader title={routine.name} back={{ href: "/routines", label: "Routines" }}>
        {lead && (
          <div className="flex flex-wrap gap-2">
            {!proposed && <EditRoutine {...form} />}
            {proposed ? <ActionButton action={deleteRoutine} fields={{ routineId: id }} variant="ghost">Discard</ActionButton> : <DeleteRoutine id={id} name={routine.name} />}
          </div>
        )}
      </PageHeader>
      {proposed ? (
        <>
          <p className="max-w-prose text-lg text-pretty">Asbuilt learned this by watching your team. {lead ? "Correct what it got wrong, then accept it." : "A lead engineer checks it before it is used."}</p>
          {routine.draft && (
            <Section title="The same request, answered twice">
              <div className="grid grid-cols-1 gap-0.5 md:grid-cols-2">
                <Sheet><h3 className="font-bold">Your team sent</h3><p className="break-words whitespace-pre-wrap">{routine.draft.sent}</p></Sheet>
                <Sheet><h3 className="font-bold">Asbuilt would send</h3><p className="break-words whitespace-pre-wrap">{routine.draft.replay}</p></Sheet>
              </div>
            </Section>
          )}
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
            {lead ? <Section title="The routine"><AcceptRoutine {...form} /></Section> : <Section title="Which requests belong here"><p className="break-words">{routine.guide}</p></Section>}
            {route}
          </div>
          {routine.draft && (
            <details>
              <summary className="min-h-11 cursor-pointer content-center text-lg font-bold">How Asbuilt writes the answer</summary>
              <div className="pt-4"><RecipeView recipe={routine.draft.recipe} /></div>
            </details>
          )}
        </>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="flex min-w-0 flex-col gap-8">
            <Section title="Permission">
              <Sheet>
                {routine.status === "automatic" ? (
                  <>
                    <p className="text-lg font-bold">{routine.paused ? "Paused" : "Asbuilt answers these alone"}</p>
                    <p className="text-pretty text-muted-foreground">{routine.permittedBy ? `Allowed by ${routine.permittedBy}. ` : ""}It still stops for anything dangerous, unclear or unusual. One wrong answer ends this permission.</p>
                    {lead && <ActionButton action={permitRoutine} fields={{ routineId: id, allow: "no" }} variant="outline" className="self-start">Take permission back</ActionButton>}
                  </>
                ) : (
                  <>
                    <p className="text-lg font-bold">People send every answer</p>
                    <RecordBar row={routine.row} needed={routine.needed} />
                    <p className="text-pretty text-muted-foreground">A match means your team used the same teams, in the same order, and sent the answer as Asbuilt prepared it.</p>
                    {ready && !routine.stopTeam && <Notice action={lead && <Button asChild variant="outline"><Link href="/contact-form">Choose team</Link></Button>}>Choose who takes dangerous requests first.</Notice>}
                    {lead && <ActionButton action={permitRoutine} fields={{ routineId: id, allow: "yes" }} disabled={!ready || !routine.stopTeam} className="self-start">Let Asbuilt answer alone</ActionButton>}
                  </>
                )}
              </Sheet>
            </Section>
            {route}
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            <Section title="Which requests belong here">
              <p className="break-words">{routine.guide}</p>
              {routine.recipe && <Link href={`/recipes/${routine.recipe.id}`} className="flex min-h-11 items-center self-start underline underline-offset-4">Recipe for the answer</Link>}
            </Section>
            <Section title="Record">
              {routine.recent.length ? (
                <List label="Record">
                  {routine.recent.map((run) => (
                    <ListRow key={run.requestId} href={`/requests/${run.requestId}`} title={run.subject}
                      detail={run.automatic ? "Asbuilt answered it" : run.matched ? "Asbuilt would have done the same" : <span className="flex flex-col">{run.differences.map((text) => <span key={text}>{text}</span>)}</span>}
                      end={<Time at={run.createdAt} />} />
                  ))}
                </List>
              ) : <Empty><p>The next request of this kind starts the record.</p></Empty>}
            </Section>
          </div>
        </div>
      )}
      {proposed && !routine.draft && routine.recipe && <p>Answers use the recipe <Link href={`/recipes/${routine.recipe.id}`} className="underline underline-offset-4">{routine.recipe.name}</Link>.</p>}
    </Page>
  );
}
