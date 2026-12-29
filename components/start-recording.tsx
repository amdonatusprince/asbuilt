"use client";

import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";

export function StartRecording({ action }: { action: React.ComponentProps<typeof ActionForm>["action"] }) {
  return (
    <ActionForm action={action} className="flex max-w-xl flex-col gap-4 bg-background p-5">
      {(pending) => (
        <>
          <Field label="What are you about to do?" name="name" required maxLength={120} autoComplete="off" />
          <Button type="submit" className="self-start" disabled={pending} aria-busy={pending}>Continue</Button>
        </>
      )}
    </ActionForm>
  );
}
