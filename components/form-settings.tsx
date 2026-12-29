"use client";

import { saveForm, saveStop } from "@/app/request-actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Checkbox, TextArea } from "@/components/request-panel";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

const frame = "flex flex-col gap-6 bg-background p-5";

export function FormSettings({ company, form }: { company: string; form: { title: string; intro: string; open: boolean } | null }) {
  return (
    <ActionForm action={saveForm} className={frame}>
      {(pending) => (
        <>
          <Field label="Title" name="title" required maxLength={120} autoComplete="off" defaultValue={form?.title ?? `Contact ${company}`} />
          <TextArea id="intro" name="intro" label="Introduction (optional)" maxLength={1000} defaultValue={form?.intro} />
          <Checkbox name="open" defaultChecked={form?.open ?? true}>Open to anyone with the link</Checkbox>
          <Button type="submit" className="self-start" disabled={pending} aria-busy={pending}>Save form</Button>
        </>
      )}
    </ActionForm>
  );
}

export function StopSettings({ teams, form }: { teams: { id: string; name: string }[]; form: { stopTeamId: string | null; stopWords: string[]; stopRule: string } }) {
  return (
    <ActionForm action={saveStop} className={frame}>
      {(pending) => (
        <>
          <div className="flex flex-col gap-2">
            <Label htmlFor="stopTeamId">Team that takes them</Label>
            <Select id="stopTeamId" name="stopTeamId" required defaultValue={form.stopTeamId ?? ""}>
              <option value="" disabled>Choose a team</option>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </Select>
          </div>
          <TextArea id="stopWords" name="stopWords" label="Words that always stop it (optional)" hint="One on each line. These work even when Gemini doesn't." className="min-h-32" defaultValue={form.stopWords.join("\n")} />
          <TextArea id="stopRule" name="stopRule" label="When else should it stop? (optional)" maxLength={2000} defaultValue={form.stopRule} />
          <Button type="submit" className="self-start" disabled={pending} aria-busy={pending}>Save safety stop</Button>
        </>
      )}
    </ActionForm>
  );
}
