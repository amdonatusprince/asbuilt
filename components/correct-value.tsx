"use client";

import { useState } from "react";
import { correctValue } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Kind } from "@/lib/engine/types";

type Other = { source: string; name: string; value: string };

export function CorrectValue({ jobId, draftId, field, value, others }: { jobId: string; draftId: string; field: { key: string; label: string; kind: Kind }; value: string; others: Other[] }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState(others[0]?.source ?? "");
  const input = { name: "value", required: true, defaultValue: value };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" aria-label={`${value ? "Change" : "Add"} ${field.label}`}>{value ? "Change" : "Add"}</Button></DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto">
        <DialogTitle className="break-words">{field.label}</DialogTitle>
        <ActionForm action={correctValue} onDone={() => setOpen(false)} className="flex flex-col gap-6">
          {(pending) => (
            <>
              <input type="hidden" name="jobId" value={jobId} />
              <input type="hidden" name="draftId" value={draftId} />
              <input type="hidden" name="field" value={field.key} />
              {others.length > 0 && (
                <fieldset className="flex flex-col">
                  <legend className="sr-only">Value to use</legend>
                  {[...others, { source: "", name: "", value: "Another value" }].map((row) => (
                    <label key={row.source} className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
                      <input type="radio" name="source" value={row.source} checked={source === row.source} onChange={() => setSource(row.source)} className="size-5 shrink-0 accent-foreground" />
                      <span className="min-w-0 break-words"><span className="font-bold">{row.value}</span>{row.name && <span className="block text-muted-foreground">{row.name}</span>}</span>
                    </label>
                  ))}
                </fieldset>
              )}
              {!source && (field.kind === "written" ? (
                <div className="flex flex-col gap-2"><Label htmlFor="value">Right value</Label><Textarea id="value" className="min-h-40" maxLength={20_000} {...input} /></div>
              ) : <Field label="Right value" type={field.kind === "date" ? "date" : "text"} inputMode={field.kind === "number" ? "decimal" : undefined} autoComplete="off" maxLength={2000} {...input} />)}
              <div className="flex flex-col gap-2">
                <Label htmlFor="reason">Why is this right?</Label>
                <Textarea id="reason" name="reason" required minLength={5} maxLength={500} />
              </div>
              <Button type="submit" disabled={pending} aria-busy={pending}>Save change</Button>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
