import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { startRecording } from "@/app/actions";
import { Page, PageHeader } from "@/components/page";
import { StartRecording } from "@/components/start-recording";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Record a job" };

export default async function Record() {
  if ((await requireUser()).role !== "lead") notFound();
  return (
    <Page>
      <PageHeader title="Record a job" back={{ href: "/recipes", label: "Recipes" }} />
      <StartRecording action={startRecording} />
    </Page>
  );
}
