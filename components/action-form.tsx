"use client";

import { useRef, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

type Action = (data: FormData) => Promise<ActionResult | void>;

/** Every change goes through here, so each one reports its result as a toast. */
export function ActionForm({ action, onDone, children, className }: {
  action: Action; onDone?: () => void; className?: string; children: (pending: boolean) => React.ReactNode;
}) {
  const [pending, start] = useTransition();
  const busy = useRef(false);
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy.current) return;
        busy.current = true;
        const data = new FormData(event.currentTarget);
        start(async () => {
          try {
            const result = await action(data);
            if (result?.ok) {
              toast.success(result.message);
              onDone?.();
            } else if (result) toast.error(result.message);
          } catch (error) {
            // Next.js uses errors with a digest to redirect.
            if (error instanceof Error && "digest" in error && String(error.digest).startsWith("NEXT_")) throw error;
            toast.error("Asbuilt couldn't be reached. Try again.");
          } finally {
            busy.current = false;
          }
        });
      }}
    >
      {children(pending)}
    </form>
  );
}

export function ActionButton({ action, fields = {}, children, className, ...button }: {
  action: Action; fields?: Record<string, string>;
} & Omit<React.ComponentProps<typeof Button>, "type">) {
  return (
    <ActionForm action={action} className={className}>
      {(pending) => (
        <>
          {Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <Button {...button} type="submit" className="w-full" disabled={pending || button.disabled} aria-busy={pending}>{children}</Button>
        </>
      )}
    </ActionForm>
  );
}
