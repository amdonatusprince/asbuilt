import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { readRequestAgain, takeRequest } from "@/app/request-actions";
import { ActionButton } from "@/components/action-form";
import { Live } from "@/components/live";
import { Notice } from "@/components/notice";
import { Page, PageHeader, Section, Sheet } from "@/components/page";
import { AddNote, AnswerForm, MarkWrong, PassOn, UseRecipe } from "@/components/request-panel";
import { RouteSteps } from "@/components/route-steps";
import { Time } from "@/components/time";
import { Button } from "@/components/ui/button";
import { getRequest, pulse } from "@/lib/server/requests";
import { recipesFor } from "@/lib/server/routines";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Request" };

type Request = NonNullable<Awaited<ReturnType<typeof getRequest>>>;
type Event = Request["events"][number];

const headline = ({ kind, by, team }: Event, customer: string) => {
  const who = by ?? "Asbuilt";
  return {
    message: `${customer} wrote`, sorted: team ? `Asbuilt sent it to ${team}` : "Asbuilt found no team for it", stopped: team ? `Asbuilt stopped and called ${team}` : "Asbuilt stopped",
    assigned: `${who} moved it to ${team ?? "another team"}`, handoff: `${who} passed it to ${team ?? "another team"}`, note: who, prepared: `${who} prepared an answer`,
    held: "Asbuilt left it to a person", reply: `${who} answered`, wrong: `${who} marked the answer as wrong`, failed: "Something didn't work",
  }[kind];
};

function History({ events, customer }: { events: Event[]; customer: string }) {
  return (
    <ol className="flex flex-col">
      {events.map((event, index) => (
        <li key={event.id} className="relative flex gap-4 pb-6 last:pb-0">
          {index < events.length - 1 && <span className="absolute top-3 bottom-[-0.375rem] left-[5px] w-px bg-input" aria-hidden />}
          <span className={`relative mt-1.5 size-[11px] shrink-0 ${event.kind === "stopped" || event.kind === "wrong" ? "bg-mark" : event.by || event.kind === "message" ? "border border-input bg-ground" : "bg-foreground"}`} aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex flex-wrap justify-between gap-x-4"><span className="font-bold break-words">{headline(event, customer)}</span><Time at={event.createdAt} /></span>
            {/* The request and its answers are already on the page in full. */}
            {event.text && !["prepared", "message", "reply"].includes(event.kind) && <span className="line-clamp-6 break-words whitespace-pre-wrap text-muted-foreground">{event.text}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const [version, request, recipes] = await Promise.all([pulse(user), getRequest(user, id), recipesFor(user)]);
  if (!request) notFound();
  const { contact, details, prepared, routine } = request;
  const open = request.status === "open";
  const reading = request.sorting === "waiting" || request.sorting === "working";
  const messages = request.events.filter((event) => event.kind === "message");
  const answers = request.events.filter((event) => event.kind === "reply");
  const missing = prepared?.missing.length ? prepared.missing : null;
  return (
    <Page>
      <Live version={version} />
      <PageHeader title={request.subject} back={{ href: open ? "/requests" : "/requests?status=answered", label: "Requests" }} />
      {open && request.stopped && details?.stop && (
        <div role="status" className="flex flex-col gap-1 border-2 border-mark bg-background p-5">
          <p className="text-lg font-bold text-mark">Asbuilt stopped. A person must handle this.</p>
          <p className="break-words">{details.stop}</p>
        </div>
      )}
      {open && request.sorting === "failed" && <Notice action={<ActionButton action={readRequestAgain} fields={{ requestId: id }} variant="outline">Read again</ActionButton>}>Asbuilt couldn&apos;t read this request.</Notice>}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-8">
          <Section title="Request">
            <Sheet>
              {messages.map((message) => <p key={message.id} className="text-lg break-words whitespace-pre-wrap">{message.text}</p>)}
              {request.files.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                  {request.files.map((file) => (
                    <li key={file.id}>
                      <a href={`/requests/${id}/photos/${file.id}`} target="_blank" rel="noreferrer" className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element -- Private and decrypted for each view, so it must not go through the image cache. */}
                        <img src={`/requests/${id}/photos/${file.id}`} alt={details?.photo || file.name} className="h-48 max-w-full object-cover" />
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {details?.photo && <p className="text-pretty text-muted-foreground">Asbuilt sees: {details.photo}</p>}
            </Sheet>
          </Section>
          {answers.length > 0 && (
            <Section title={answers.length === 1 ? "Answer" : "Answers"}>
              {answers.map((answer) => <Sheet key={answer.id}><p className="break-words whitespace-pre-wrap">{answer.text}</p></Sheet>)}
              {!open && request.answeredBy === "asbuilt" && answers.at(-1)!.by === null && <div><MarkWrong requestId={id} /></div>}
            </Section>
          )}
          {open && (
            <Section title={answers.length ? "Answer again" : "Answer"}>
              {prepared && !answers.length && (
                <p className="text-pretty text-muted-foreground">
                  {missing ? <>Asbuilt couldn&apos;t find {missing.join(", ")}. Add {missing.length === 1 ? "it" : "them"} before you send.</> : prepared.look ? "Two sources disagree. Check the values before you send." : `Prepared with ${prepared.recipe}. Check it before you send.`}
                </p>
              )}
              <AnswerForm requestId={id} prepared={answers.length ? "" : prepared?.text ?? ""} busy={reading}>
                {prepared?.open && <Button asChild variant="outline"><Link href={`/work/${prepared.jobId}`}>Check values</Link></Button>}
                {!prepared && recipes.length > 0 && <UseRecipe requestId={id} recipes={recipes} />}
              </AnswerForm>
            </Section>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          <Section title="Handling">
            <Sheet>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
                <dt className="text-muted-foreground">With</dt><dd className="min-w-0 break-words">{reading ? "Asbuilt is reading it" : request.team ?? "No team yet"}</dd>
                <dt className="text-muted-foreground">{open ? "Person" : "Answered by"}</dt><dd className="min-w-0 break-words">{request.owner?.name ?? (request.answeredBy === "asbuilt" && !open ? "Asbuilt" : "Nobody yet")}</dd>
                {routine && <><dt className="text-muted-foreground">Routine</dt><dd className="min-w-0 break-words"><Link className="underline underline-offset-4" href={`/routines/${routine.id}`}>{routine.name}</Link></dd></>}
                {prepared && <><dt className="text-muted-foreground">Work</dt><dd><Link className="underline underline-offset-4" href={`/work/${prepared.jobId}`}>{prepared.reference}</Link></dd></>}
              </dl>
              {routine && routine.route.length > 0 && <RouteSteps teams={routine.route.map((step) => request.teams.find((team) => team.id === step.teamId)?.name ?? "Deleted team")} current={open ? request.team : null} />}
              {request.next && <p className="text-pretty">Your team usually passes this to <span className="font-bold">{request.next.team}</span> next.{request.next.why && ` ${request.next.why}`}</p>}
              {open && (
                <div className="flex flex-wrap gap-2">
                  {request.owner?.id !== user.id && <ActionButton action={takeRequest} fields={{ requestId: id }}>Take it</ActionButton>}
                  {request.teams.some((team) => team.id !== request.teamId) && <PassOn key={request.teamId} requestId={id} teams={request.teams} current={request.teamId} next={request.next} />}
                  <AddNote requestId={id} />
                </div>
              )}
              {request.run && !request.run.automatic && (request.run.matched
                ? <p>Asbuilt would have done the same.</p>
                : <div className="flex flex-col gap-1"><p>Asbuilt would have done this differently.</p>{request.run.differences.map((text) => <p key={text} className="break-words text-muted-foreground">{text}</p>)}</div>)}
            </Sheet>
          </Section>
          <Section title="Customer">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-muted-foreground">Name</dt><dd className="min-w-0 break-words">{contact.name}</dd>
              {contact.company && <><dt className="text-muted-foreground">Company</dt><dd className="min-w-0 break-words">{contact.company}</dd></>}
              <dt className="text-muted-foreground">Email</dt><dd className="min-w-0 break-all">{contact.email}</dd>
              {contact.phone && <><dt className="text-muted-foreground">Phone</dt><dd className="min-w-0 break-words">{contact.phone}</dd></>}
              <dt className="text-muted-foreground">Reference</dt><dd>REQ-{request.number}</dd>
            </dl>
          </Section>
          <Section title="History"><History events={request.events} customer={contact.name} /></Section>
        </div>
      </div>
    </Page>
  );
}
