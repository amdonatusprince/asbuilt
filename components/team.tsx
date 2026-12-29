"use client";

import { useId, useRef, useState } from "react";
import { inviteMember, removeMember } from "@/app/actions";
import { saveTeam } from "@/app/request-actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Checkbox, FormDialog, TextArea } from "@/components/request-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ROLE_LABEL } from "@/lib/labels";

export function InviteForm() {
  const role = useId();
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div ref={frame}>
      <ActionForm action={inviteMember} onDone={() => frame.current?.querySelector("form")?.reset()} className="grid items-end gap-3 sm:grid-cols-[1fr_12rem_auto]">
        {(pending) => (
          <>
            <Field label="Email" name="email" type="email" autoComplete="off" required maxLength={254} />
            <div className="flex flex-col gap-2">
              <Label htmlFor={role}>Role</Label>
              <Select id={role} name="role" defaultValue="engineer">
                {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </div>
            <Button type="submit" disabled={pending} aria-busy={pending}>Send invite</Button>
          </>
        )}
      </ActionForm>
    </div>
  );
}

export function RemoveMember({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="ghost" aria-label={`Remove ${name}`}>Remove</Button></DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle className="break-words">Remove {name}?</DialogTitle>
        <p>They are signed out at once and can&apos;t get back in. Their past work stays.</p>
        <ActionForm action={removeMember} onDone={() => setOpen(false)}>
          {(pending) => (
            <>
              <input type="hidden" name="memberId" value={id} />
              <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>Remove from workspace</Button>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function TeamDialog({ team, people }: { team?: { id: string; name: string; handles: string; members: string[] }; people: { id: string; name: string }[] }) {
  return (
    <FormDialog trigger={team ? "Edit" : "Add team"} variant={team ? "outline" : "default"} title={team ? `Edit ${team.name}` : "Add a team"} action={saveTeam} submit={team ? "Save team" : "Add team"}>
      {team && <input type="hidden" name="teamId" value={team.id} />}
      <Field label="Team name" name="name" required maxLength={60} autoComplete="off" defaultValue={team?.name} />
      <TextArea id="handles" name="handles" label="What it handles" hint="Asbuilt uses this to send new requests to the right team." required maxLength={1000} defaultValue={team?.handles} />
      <fieldset className="flex flex-col">
        <legend className="mb-1 font-bold">People</legend>
        {people.map((person) => <Checkbox key={person.id} name="members" value={person.id} defaultChecked={team?.members.includes(person.id)}>{person.name}</Checkbox>)}
      </fieldset>
    </FormDialog>
  );
}
