"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { createJob, findRecord } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type App = { slug: string; name: string };

function SourceInput({ source, apps }: { source: { key: string; name: string }; apps: App[] }) {
  const id = useId();
  const [from, setFrom] = useState("text");
  const [text, setText] = useState("");
  const [origin, setOrigin] = useState("Typed in");
  const [wanted, setWanted] = useState("");
  const [finding, start] = useTransition();
  const app = apps.find((row) => row.slug === from);

  function find() {
    const data = new FormData();
    data.set("app", from);
    data.set("wanted", wanted);
    start(async () => {
      const result = await findRecord(data).catch(() => ({ ok: false, message: "Asbuilt couldn't be reached. Try again.", text: undefined }));
      if (!result.ok || !result.text) return void toast.error(result.message);
      setText(result.text);
      setOrigin(app!.name);
      toast.success(result.message);
    });
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-4 bg-background p-4">
      <legend className="sr-only">{source.name}</legend>
      <input type="hidden" name="source" value={source.key} />
      <input type="hidden" name={`${source.key}.origin`} value={origin} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0 text-lg font-bold break-words" aria-hidden>{source.name}</span>
        <Select aria-label={`Where ${source.name} comes from`} className="sm:w-52" value={from} onChange={(event) => { setFrom(event.target.value); setText(""); setOrigin("Typed in"); }}>
          <option value="text">Paste text</option>
          <option value="file">Upload a file</option>
          {apps.map((row) => <option key={row.slug} value={row.slug}>{row.name}</option>)}
        </Select>
      </div>
      {from === "file" ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}file`}>PDF, image or text file, up to 4 MB</Label>
          <input id={`${id}file`} name={`${source.key}.file`} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.md,.eml,.json,.xml,.html" className="w-full min-w-0 file:mr-4 file:h-11 file:border file:border-input file:bg-background file:px-4 file:font-bold file:text-foreground" />
        </div>
      ) : (
        <>
          {app && (
            <div className="flex flex-wrap items-end gap-3">
              <Field className="min-w-52 flex-1" label={`What to find in ${app.name}`} value={wanted} maxLength={500} autoComplete="off" onChange={(event) => setWanted(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (wanted.trim() && !finding) find(); } }} />
              <Button type="button" variant="outline" disabled={finding || !wanted.trim()} aria-busy={finding} onClick={find}>Find</Button>
            </div>
          )}
          {(!app || text) && (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}text`}>{app ? "What was found" : "Text"}</Label>
              <Textarea id={`${id}text`} name={`${source.key}.text`} className="max-h-96 min-h-40" value={text} maxLength={60_000} onChange={(event) => setText(event.target.value)} />
            </div>
          )}
        </>
      )}
    </fieldset>
  );
}

export function JobForm({ recipeId, sources, clients, apps }: { recipeId: string; sources: { key: string; name: string }[]; clients: string[]; apps: App[] }) {
  return (
    <ActionForm action={createJob} className="flex flex-col gap-6">
      {(pending) => (
        <>
          <input type="hidden" name="recipeId" value={recipeId} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title" name="title" required maxLength={120} autoComplete="off" />
            <Field label="Client" name="client" required maxLength={120} list="clients" autoComplete="off" />
            <datalist id="clients">{clients.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          <div className={`grid grid-cols-1 items-start gap-4 ${sources.length > 1 ? "lg:grid-cols-2" : ""}`}>{sources.map((source) => <SourceInput key={source.key} source={source} apps={apps} />)}</div>
          <Button type="submit" className="self-start" disabled={pending} aria-busy={pending}>Prepare work</Button>
        </>
      )}
    </ActionForm>
  );
}
