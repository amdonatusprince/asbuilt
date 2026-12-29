import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppLogo } from "@/components/app-logo";
import { SearchField } from "@/components/filters";
import { DocumentCheck } from "@/components/document-check";
import { PassesDrawing } from "@/components/passes-drawing";
import { Button } from "@/components/ui/button";
import { textParam } from "@/lib/params";
import { listApps } from "@/lib/server/composio";
import { getUser } from "@/lib/server/session";

const LEGEND = [
  ["Your teams handle requests as they do today.", "Asbuilt watches who deals with each one, in which order, and what they send."],
  ["Asbuilt prepares the same answer beside them.", "Once it has matched your people enough times in a row, a lead can let it answer that kind of request alone."],
  ["Danger never gets an automatic answer.", "Asbuilt stops, says why, and alerts the people you chose."],
];
const LIMITS = [
  ["A lead gives permission, one kind of request at a time.", "The record has to be long enough first. Nobody can skip it."],
  ["A second model checks every answer before it goes.", "If a value is missing, two sources disagree or the answer looks wrong, a person gets it instead."],
  ["One wrong answer ends the permission.", "Asbuilt goes back to preparing answers for people, and starts its record again."],
  ["Anyone can pause it.", "One button stops everything Asbuilt does alone. Only a lead can start it again."],
];
const PRIVATE = [
  ["Each company has its own encryption key.", "Requests, photos, answers and recipes are encrypted before they reach the database."],
  ["You choose who gets in.", "People join only when a lead engineer invites them, and every email address is confirmed."],
  ["Every step is on the record.", "Each request keeps who had it, who passed it on and why. Nothing in it can be edited."],
  ["Logins stay out of Asbuilt.", "When you connect an app, Composio holds the login. Asbuilt never stores it."],
];
const wide = "mx-auto w-full max-w-[84rem] px-4 md:px-8";
const action = "h-12 px-6 text-base font-bold";
const link = "flex h-11 items-center text-base underline-offset-4 hover:underline";

/** Read from Composio. If it can't be reached, the page is simply shorter. */
async function Apps({ search }: { search: string }) {
  const apps = await listApps().catch(() => null);
  if (!apps?.length) return null;
  const words = search.toLowerCase();
  const found = words ? apps.filter((app) => app.name.toLowerCase().includes(words) || app.slug.includes(words)) : apps;
  const shown = found.slice(0, 28);
  const more = found.length - shown.length;
  return (
    <section id="apps" className="bg-background py-24 md:py-32">
      <div className={`${wide} grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16`}>
        <div className="flex flex-col items-start gap-6">
          <h2 className="font-serif text-statement text-balance">Look up the systems you run on</h2>
          <p className="max-w-[26rem] text-lg text-pretty text-muted-foreground">{apps.length.toLocaleString("en-GB")} apps can be connected through Composio. Asbuilt reads a record from them when a job needs it, and never changes one.</p>
          <div className="flex w-full max-w-[26rem]"><SearchField label="Search apps" /></div>
        </div>
        <div className="lg:min-h-96">
          {shown.length ? (
            <ul aria-label="Apps" className="flex flex-wrap gap-x-8 gap-y-5 text-xl">
              {shown.map((app) => <li key={app.slug} className="flex items-center gap-3"><AppLogo src={app.logo} name={app.name} />{app.name}</li>)}
              {more > 0 && <li className="text-muted-foreground">and {more.toLocaleString("en-GB")} more</li>}
            </ul>
          ) : <p className="text-xl">No app has “{search}” in its name.</p>}
        </div>
      </div>
    </section>
  );
}

function Points({ title, rows }: { title: string; rows: string[][] }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
      <h2 className="max-w-[14ch] font-serif text-statement text-balance">{title}</h2>
      <dl className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {rows.map(([name, text]) => (
          <div key={name} className="flex flex-col gap-2"><dt className="text-lg font-bold text-pretty">{name}</dt><dd className="text-pretty text-muted-foreground">{text}</dd></div>
        ))}
      </dl>
    </div>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, params] = await Promise.all([getUser(), searchParams]);
  if (user) redirect("/requests");
  return (
    <div className="flex flex-1 flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:bg-background focus:p-3">Skip to content</a>
      <header className={`${wide} flex h-20 items-center justify-between gap-4`}>
        <Image src="/brand/asbuilt-logo-white.svg" alt="Asbuilt" width={127} height={32} priority unoptimized />
        <nav aria-label="Main" className="flex items-center gap-8">
          <a href="#limits" className={`${link} hidden md:flex`}>Limits</a>
          <a href="#check" className={`${link} hidden md:flex`}>Try a correction</a>
          <a href="#apps" className={`${link} hidden md:flex`}>Apps</a>
          <a href="#privacy" className={`${link} hidden md:flex`}>Privacy</a>
          <Link href="/sign-in" className={`${link} font-bold`}>Sign in</Link>
        </nav>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        <section className={`${wide} pt-10 pb-24 md:pt-20 md:pb-36`}>
          <div className="grid items-end gap-8 lg:grid-cols-[1.5fr_1fr] lg:gap-16">
            <h1 className="max-w-[12ch] font-serif text-display text-balance">AI that earns the right to act</h1>
            <div className="flex flex-col items-start gap-6">
              <p className="max-w-[32rem] text-lg text-pretty text-muted-foreground">Asbuilt is the execution layer for energy, defense and other mission-critical industries. It learns how your teams handle customer requests, and answers alone only after it has proved it would do the same.</p>
              <Button asChild className={action}><Link href="/sign-up">Create workspace</Link></Button>
            </div>
          </div>
          <PassesDrawing className="mt-14 hidden h-auto w-full md:block lg:mt-20" />
          <PassesDrawing tall className="mt-14 h-auto w-full md:hidden" />
          <ol className="mt-12 flex flex-col gap-10 md:mt-10 md:grid md:grid-cols-3 md:gap-12">
            {LEGEND.map(([title, text]) => <li key={title} className="flex flex-col gap-2"><span className="text-lg font-bold text-pretty">{title}</span><span className="text-pretty text-muted-foreground">{text}</span></li>)}
          </ol>
        </section>

        <section id="limits" className="bg-background py-24 md:py-32"><div className={wide}><Points title="What holds it back" rows={LIMITS} /></div></section>

        <section id="check" className={`${wide} py-24 md:py-32`}>
          <div className="mb-10 flex flex-col gap-3 lg:mb-12">
            <h2 className="font-serif text-statement text-balance">Try a correction from your own work</h2>
            <p className="max-w-[38rem] text-lg text-pretty text-muted-foreground">Mistakes start when two documents give different answers. Correct one here and see the rule Asbuilt would learn. Nothing you type is sent or saved.</p>
          </div>
          <DocumentCheck />
        </section>

        <Suspense fallback={<div id="apps" className="min-h-[40rem] bg-background" />}><Apps search={textParam(params, "search")} /></Suspense>

        <section id="privacy" className={`${wide} py-24 md:py-32`}><Points title="What stays private" rows={PRIVATE} /></section>
      </main>

      <footer className="bg-background">
        <div className={`${wide} flex flex-col gap-16 pt-20 pb-10`}>
          <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-end">
            <p className="max-w-[22ch] font-serif text-statement text-balance">Open one form, and let Asbuilt watch your next request</p>
            <Button asChild className={action}><Link href="/sign-up">Create workspace</Link></Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
            <Image src="/brand/asbuilt-logo-white.svg" alt="Asbuilt" width={95} height={24} unoptimized />
            <nav aria-label="Footer" className="flex flex-wrap gap-x-8">
              <a href="#limits" className={link}>Limits</a>
              <a href="#check" className={link}>Try a correction</a>
              <a href="#apps" className={link}>Apps</a>
              <a href="#privacy" className={link}>Privacy</a>
              <Link href="/sign-in" className={link}>Sign in</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
