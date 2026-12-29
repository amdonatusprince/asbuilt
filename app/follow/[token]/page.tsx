import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Refresh } from "@/components/refresh";
import { PublicPage } from "@/components/public-page";
import { WriteAgain } from "@/components/request-form";
import { Time } from "@/components/time";
import { getFollowed } from "@/lib/server/forms";
import { recover } from "@/lib/server/requests";

export const maxDuration = 300;
export const metadata: Metadata = { title: { absolute: "Your request" }, robots: { index: false }, referrer: "no-referrer" };

export default async function Follow({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const request = await getFollowed(token);
  if (!request) notFound();
  const { company } = request;
  const open = request.status === "open";
  // The customer waits here right after sending, so this also finds a request whose reading was cut off.
  if (open) after(() => recover().catch((error) => console.error("Recovery failed", error instanceof Error ? error.name : "unknown")));
  return (
    <PublicPage company={company} title={request.subject}>
      {open && <Refresh />}
      <p role="status" className="text-lg text-pretty">
        {!open ? `${company} answered your request.` : request.stopped ? `A person at ${company} is dealing with this now.` : `${company} has your request. The answer will appear here and in your email.`}
      </p>
      <ol aria-label="Messages" className="flex flex-col gap-0.5">
        {request.messages.map((message) => (
          <li key={message.id} className={message.answer ? "flex flex-col gap-3 bg-popover p-5" : "flex flex-col gap-3 bg-background p-5"}>
            <span className="flex flex-wrap justify-between gap-x-4"><span className="font-bold">{message.answer ? company : "You"}</span><Time at={message.createdAt} /></span>
            <p className="break-words whitespace-pre-wrap">{message.text}</p>
            {message.automatic && <p className="text-muted-foreground">Answered automatically. Write back to reach a person.</p>}
          </li>
        ))}
      </ol>
      <WriteAgain token={token} />
      <p className="text-muted-foreground">Reference REQ-{request.number}. This page is private. Anyone with its link can read it.</p>
    </PublicPage>
  );
}
