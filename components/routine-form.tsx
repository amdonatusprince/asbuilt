"use client";

import { acceptRoutine, deleteRoutine, saveRoutine } from "@/app/request-actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { FormDialog, TextArea } from "@/components/request-panel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

type Routine = { id: string; name: string; guide: string; needed: number };

function Fields({ routine, choices }: { routine: Routine; choices: readonly number[] }) {
  return (
    <>
      <input type="hidden" name="routineId" value={routine.id} />
      <Field label="Name" name="name" defaultValue={routine.name} required maxLength={80} autoComplete="off" />
      <TextArea id="guide" name="guide" label="Which requests belong here" className="min-h-32" defaultValue={routine.guide} required maxLength={1000} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="needed">Matches in a row before Asbuilt may answer alone</Label>
        <Select id="needed" name="needed" defaultValue={routine.needed} className="sm:w-32">{choices.map((value) => <option key={value} value={value}>{value}</option>)}</Select>
      </div>
    </>
  );
}

export function AcceptRoutine(props: { routine: Routine; choices: readonly number[] }) {
  return (
    <ActionForm action={acceptRoutine} className="flex flex-col gap-6 bg-background p-5">
      {(pending) => <><Fields {...props} /><Button type="submit" className="self-start" disabled={pending} aria-busy={pending}>Accept routine</Button></>}
    </ActionForm>
  );
}

export function EditRoutine(props: { routine: Routine; choices: readonly number[] }) {
  return <FormDialog trigger="Edit" title="Edit routine" action={saveRoutine} submit="Save routine" wide><Fields {...props} /></FormDialog>;
}

export function DeleteRoutine({ id, name }: { id: string; name: string }) {
  return (
    <FormDialog trigger="Delete" variant="ghost" title={`Delete ${name}?`} action={deleteRoutine} submit="Delete routine">
      <input type="hidden" name="routineId" value={id} />
      <p>Its record is lost, so Asbuilt would have to earn permission again from the start. The requests and the recipe stay.</p>
    </FormDialog>
  );
}
