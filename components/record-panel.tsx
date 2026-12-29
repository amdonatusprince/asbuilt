"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { addNote, deleteRecording, finishRecording, removeStep } from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/action-form";
import { Empty, List, Row } from "@/components/list";
import { Section, Sheet } from "@/components/page";
import { useRecorder } from "@/components/recorder";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Step = { id: string; kind: "screen" | "note"; note: string };
const never = () => () => undefined;

export function RecordPanel({ id, steps }: { id: string; steps: Step[] }) {
  const { active, screens, share, stop } = useRecorder();
  const router = useRouter();
  const note = useRef<HTMLDivElement>(null);
  const canShare = useSyncExternalStore(never, () => !!navigator.mediaDevices?.getDisplayMedia, () => true);
  const recording = active === id;
  const pictures = new Map(screens.map((screen) => [screen.id, screen.picture]));
  const saved = screens.length;
  useEffect(() => { if (saved) router.refresh(); }, [saved, router]);

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[22rem_1fr] lg:gap-12">
      <div className="flex flex-col gap-4">
        <Sheet>
          <h2 className="text-lg font-bold" role="status">{recording ? "Recording" : steps.length ? "Recording stopped" : "Share your screen"}</h2>
          <p className="text-pretty">
            {recording
              ? "Do the job in the tab or window you shared. Each new screen is kept, then come back here."
              : canShare
                ? "Pick the tab or window you work in, then do the job as usual. Only what you share is recorded."
                : "Recording the screen needs a computer. You can still describe each step in a note."}
          </p>
          {recording
            ? <Button variant="outline" onClick={() => void stop()}>Stop recording</Button>
            : canShare && <Button variant={steps.length ? "outline" : "default"} onClick={() => void share(id)}>{steps.length ? "Record more" : "Start recording"}</Button>}
          {steps.length > 0 && (
            <ActionButton action={async (data) => { await stop(); return finishRecording(data); }} fields={{ recordingId: id }}>Make recipe</ActionButton>
          )}
        </Sheet>
        <div ref={note}>
          <ActionForm action={addNote} onDone={() => note.current?.querySelector("form")?.reset()} className="flex flex-col gap-3">
            {(pending) => (
              <>
                <input type="hidden" name="recordingId" value={id} />
                <Label htmlFor="note">Explain a choice you made</Label>
                <Textarea id="note" name="note" required maxLength={1000} />
                <Button type="submit" variant="outline" className="self-start" disabled={pending} aria-busy={pending}>Add note</Button>
              </>
            )}
          </ActionForm>
        </div>
      </div>
      <Section title="Steps">
        {steps.length ? (
          <List label="Steps">
            {steps.map((step, index) => (
              <Row key={step.id} className="flex-wrap items-center justify-between">
                <span className="flex min-w-0 flex-1 items-center gap-4">
                  {pictures.has(step.id) && <Image src={pictures.get(step.id)!} alt="" width={128} height={72} unoptimized className="h-18 w-32 shrink-0 object-cover object-top" />}
                  <span className="min-w-0 break-words">{step.kind === "note" ? step.note : `Screen at step ${index + 1}`}</span>
                </span>
                <ActionButton variant="ghost" aria-label={`Remove step ${index + 1}`} action={removeStep} fields={{ recordingId: id, stepId: step.id }}>Remove</ActionButton>
              </Row>
            ))}
          </List>
        ) : <Empty>Each screen and note appears here.</Empty>}
        <p className="text-muted-foreground">Gemini takes up to a minute to write the recipe from these. The pictures are then deleted.</p>
        <ActionButton variant="ghost" className="self-start" action={async (data) => { await stop(); return deleteRecording(data); }} fields={{ recordingId: id }}>Delete recording</ActionButton>
      </Section>
    </div>
  );
}
