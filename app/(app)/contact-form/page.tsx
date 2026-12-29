import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { CopyButton } from "@/components/copy-button";
import { FormSettings, StopSettings } from "@/components/form-settings";
import { Empty } from "@/components/list";
import { Notice } from "@/components/notice";
import { Page, PageHeader, Section, Sheet } from "@/components/page";
import { Button } from "@/components/ui/button";
import { getForm } from "@/lib/server/forms";
import { requireUser } from "@/lib/server/session";
import { teamsOf } from "@/lib/server/teams";

export const metadata: Metadata = { title: "Contact form" };

export default async function ContactForm() {
  const user = await requireUser();
  const [form, teams] = await Promise.all([getForm(user), teamsOf(user.workspaceId)]);
  const lead = user.role === "lead";
  // Dark on light, because many phone cameras can't read a light code on a dark page.
  const code = form?.open ? `data:image/svg+xml;utf8,${encodeURIComponent(await QRCode.toString(form.url, { type: "svg", margin: 2, color: { dark: "#0e1215", light: "#e9eef0" } }))}` : null;
  const local = form && ["localhost", "127.0.0.1"].includes(new URL(form.url).hostname);
  return (
    <Page>
      <PageHeader title="Contact form" />
      {!lead && !form ? <Empty><p>A lead engineer hasn&apos;t set up the form yet.</p></Empty> : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="flex min-w-0 flex-col gap-8">
            {form && (
              <Section title="Share it">
                <Sheet>
                  {code ? (
                    <>
                      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                        {/* eslint-disable-next-line @next/next/no-img-element -- Drawn here, so there is nothing to load or resize. */}
                        <img src={code} alt="QR code that opens the form" width={176} height={176} className="size-44 shrink-0" />
                        <p className="min-w-0 text-lg break-all">{form.url}</p>
                      </div>
                      <div className="flex flex-wrap gap-2"><CopyButton text={form.url} /><Button asChild variant="outline"><a href={form.url} target="_blank" rel="noreferrer">Open form</a></Button></div>
                      {local && <Notice info>This link works on this computer only, until Asbuilt has a public address.</Notice>}
                    </>
                  ) : <p>The form is closed, so its link shows nothing to fill in.</p>}
                </Sheet>
              </Section>
            )}
            {lead && <Section title="What customers see"><FormSettings company={user.workspaceName} form={form && { title: form.title, intro: form.intro, open: form.open }} /></Section>}
          </div>
          {form && (
            <Section title="Safety stop">
              <p className="text-pretty text-muted-foreground">Asbuilt never answers a request that sounds dangerous. It stops, alerts this team by email and waits for a person.</p>
              {!teams.length ? <Empty><p>Add the team that takes dangerous requests first.</p>{lead && <Button asChild variant="outline"><Link href="/team">Add teams</Link></Button>}</Empty>
                : lead ? <StopSettings teams={teams} form={{ stopTeamId: form.stopTeamId, stopWords: form.stopWords, stopRule: form.stopRule }} />
                : <Sheet><p>{teams.find((team) => team.id === form.stopTeamId)?.name ?? "No team is chosen yet."}</p></Sheet>}
            </Section>
          )}
        </div>
      )}
    </Page>
  );
}
