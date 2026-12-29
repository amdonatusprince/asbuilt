"use client";

import { ArrowUpIcon } from "lucide-react";
import { useId, useState } from "react";
import { saveRecipe } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Section } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { isRead, KINDS, type Field as RecipeField, type Kind, type Recipe, type Source } from "@/lib/engine/types";
import { KIND_LABEL } from "@/lib/labels";

const newKey = () => `n${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
const replace = <T,>(rows: T[], index: number, part: Partial<T>) => rows.map((row, at) => (at === index ? { ...row, ...part } : row));

/** A field that was just added starts open. After that, the person decides. */
function openNew(row: HTMLDetailsElement | null) {
  if (!row || row.dataset.seen) return;
  row.dataset.seen = "true";
  row.open = !row.querySelector("input")?.value;
}

function Area({ label, ...input }: { label: string } & React.ComponentProps<typeof Textarea>) {
  const id = useId();
  return <div className="flex min-w-0 flex-col gap-2"><Label htmlFor={id}>{label}</Label><Textarea id={id} {...input} /></div>;
}

export function RecipeForm({ name = "", initial, ids }: { name?: string; initial?: Recipe; ids?: Record<string, string> }) {
  const [sources, setSources] = useState<Source[]>(initial?.sources ?? [{ key: "source", name: "", text: "" }]);
  const [fields, setFields] = useState<RecipeField[]>(initial?.fields ?? [{ key: "field", label: "", kind: "text", guide: "", source: "source", formula: "" }]);
  const [output, setOutput] = useState(initial?.output ?? "");
  const [steps, setSteps] = useState(initial?.steps.join("\n") ?? "");
  const id = useId();
  const recipe: Recipe = { sources, fields, output, steps: steps.split("\n").map((step) => step.trim()).filter(Boolean) };

  return (
    <ActionForm action={saveRecipe} className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
      {(pending) => (
        <>
          {Object.entries(ids ?? {}).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
          <input type="hidden" name="recipe" value={JSON.stringify(recipe)} />
          <div className="flex min-w-0 flex-col gap-10">
          <Field label="Name of the work" name="name" defaultValue={name} required maxLength={120} autoComplete="off" />

          <Section title="Sources">
            <p className="text-muted-foreground">What a person reads to do this work, such as an email, a drawing or a record.</p>
            {sources.map((source, index) => (
              <div key={source.key} className="flex flex-col gap-4 bg-background p-4">
                <div className="flex items-end gap-3">
                  <Field className="flex-1" label={`Source ${index + 1}`} value={source.name} required maxLength={80} onChange={(event) => setSources(replace(sources, index, { name: event.target.value }))} />
                  {sources.length > 1 && (
                    <Button variant="ghost" type="button" aria-label={`Remove source ${index + 1}`} onClick={() => {
                      const left = sources.filter((row) => row !== source);
                      setSources(left);
                      setFields(fields.map((field) => (field.source === source.key ? { ...field, source: left[0].key } : field)));
                    }}>Remove</Button>
                  )}
                </div>
                <details onInvalidCapture={(event) => { event.currentTarget.open = true; }} open={!!initial?.sources.some((row) => row.key === source.key && row.text)}>
                  <summary className="min-h-11 cursor-pointer content-center">Use the same text every time</summary>
                  <Area label="Text" value={source.text} maxLength={60_000} onChange={(event) => setSources(replace(sources, index, { text: event.target.value }))} />
                </details>
              </div>
            ))}
            {sources.length < 6 && <Button type="button" variant="outline" className="self-start" onClick={() => setSources([...sources, { key: newKey(), name: "", text: "" }])}>Add source</Button>}
          </Section>

          <Section title="Fields">
            <p className="text-muted-foreground">Every value this work needs, in the order it is worked out.</p>
            <div className="flex flex-col gap-0.5">
            {fields.map((field, index) => {
              const set = (part: Partial<RecipeField>) => setFields(replace(fields, index, part));
              return (
                // Opens itself when something inside is missing, because the browser can't point at a hidden box.
                <details key={field.key} ref={openNew} onInvalidCapture={(event) => { event.currentTarget.open = true; }} className="min-w-0 bg-background">
                  <summary className="min-h-16 cursor-pointer content-center px-4 py-3">
                    <span className="font-bold break-words">{field.label || `Field ${index + 1}`}</span>
                    <span className="ml-3 text-muted-foreground">{isRead(field) ? sources.find((source) => source.key === field.source)?.name : KIND_LABEL[field.kind]}</span>
                  </summary>
                  <div className="flex flex-col gap-4 p-4 pt-1">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name" value={field.label} required maxLength={80} onChange={(event) => set({ label: event.target.value })} />
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${id}kind${field.key}`}>Type</Label>
                      <Select id={`${id}kind${field.key}`} value={field.kind} onChange={(event) => {
                        const kind = event.target.value as Kind;
                        set({ kind, source: isRead({ kind }) ? field.source || sources[0].key : "", formula: kind === "formula" ? field.formula : "" });
                      }}>
                        {KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABEL[kind]}</option>)}
                      </Select>
                    </div>
                  </div>
                  {isRead(field) && (
                    <div className="flex flex-col gap-2">
                      <Label htmlFor={`${id}source${field.key}`}>Source to trust</Label>
                      <Select id={`${id}source${field.key}`} value={field.source} onChange={(event) => set({ source: event.target.value })}>
                        {sources.map((source, at) => <option key={source.key} value={source.key}>{source.name || `Source ${at + 1}`}</option>)}
                      </Select>
                    </div>
                  )}
                  {field.kind === "formula"
                    ? <Field label="Calculation, with other fields in braces like {Hours} * {Rate}" value={field.formula} required maxLength={500} autoComplete="off" onChange={(event) => set({ formula: event.target.value })} />
                    : <Area label={field.kind === "written" ? "How to write it" : "How to find it"} value={field.guide} maxLength={1000} onChange={(event) => set({ guide: event.target.value })} />}
                  <div className="flex justify-end gap-2">
                    {index > 0 && (
                      <Button type="button" variant="ghost" size="icon" aria-label={`Move ${field.label || `field ${index + 1}`} up`} onClick={() => setFields([...fields.slice(0, index - 1), field, fields[index - 1], ...fields.slice(index + 1)])}><ArrowUpIcon aria-hidden /></Button>
                    )}
                    {fields.length > 1 && <Button type="button" variant="ghost" aria-label={`Remove ${field.label || `field ${index + 1}`}`} onClick={() => setFields(fields.filter((row) => row !== field))}>Remove</Button>}
                  </div>
                  </div>
                </details>
              );
            })}
            </div>
            {fields.length < 40 && <Button type="button" variant="outline" className="self-start" onClick={() => setFields([...fields, { key: newKey(), label: "", kind: "text", guide: "", source: sources[0].key, formula: "" }])}>Add field</Button>}
          </Section>

          </div>
          <div className="flex min-w-0 flex-col gap-10 lg:sticky lg:top-8 lg:self-start">
          <Section title="Finished work">
            <Area label="Text, with field names in braces where values go" className="min-h-64" value={output} maxLength={20_000} onChange={(event) => setOutput(event.target.value)} />
          </Section>
          <Section title="Steps">
            <Area label="What a person does, one step on each line" className="min-h-40" value={steps} onChange={(event) => setSteps(event.target.value)} />
          </Section>
          <Button type="submit" className="self-start" disabled={pending} aria-busy={pending}>Save recipe</Button>
          </div>
        </>
      )}
    </ActionForm>
  );
}
