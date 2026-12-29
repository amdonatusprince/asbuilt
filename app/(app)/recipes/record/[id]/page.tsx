import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Page, PageHeader } from "@/components/page";
import { RecipeForm } from "@/components/recipe-form";
import { RecordPanel } from "@/components/record-panel";
import { isId } from "@/lib/server/queries";
import { getRecording } from "@/lib/server/recordings";
import { requireUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Recording" };

export default async function RecordingPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireUser(), params]);
  const recording = isId(id) ? await getRecording(user, id) : null;
  if (!recording) notFound();
  return (
    <Page>
      <PageHeader title={recording.draft ? "Check the recipe" : recording.name} back={{ href: "/recipes", label: "Recipes" }} />
      {recording.draft
        ? <RecipeForm name={recording.name} initial={recording.draft} ids={{ recordingId: id }} />
        : <RecordPanel id={id} steps={recording.steps.map(({ id, kind, note }) => ({ id, kind, note: note ?? "" }))} />}
    </Page>
  );
}
