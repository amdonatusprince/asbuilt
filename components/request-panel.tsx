"use client";

import { useState } from "react";
import { addRequestNote, markWrong, passRequest, prepareAnswer, sendAnswer } from "@/app/request-actions";
import { ActionForm } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type Option = { id: string; name: string };

/** One button that opens a small form. */
export function FormDialog({ trigger, variant = "outline", title, action, submit, children, wide }: {
  trigger: string; variant?: "default" | "outline" | "ghost"; title: string; action: React.ComponentProps<typeof ActionForm>["action"]; submit: string; children: React.ReactNode; wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant={variant}>{trigger}</Button></DialogTrigger>
      <DialogContent aria-describedby={undefined} className={wide ? "sm:max-w-xl" : undefined}>
        <DialogTitle className="break-words">{title}</DialogTitle>
        <ActionForm action={action} onDone={() => setOpen(false)} className="flex flex-col gap-6">
          {(pending) => <>{children}<Button type="submit" disabled={pending} aria-busy={pending}>{submit}</Button></>}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function TextArea({ label, hint, ...props }: { label: string; hint?: string } & React.ComponentProps<typeof Textarea>) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={props.id}>{label}</Label>
      {hint && <p id={`${props.id}-hint`} className="text-muted-foreground">{hint}</p>}
      <Textarea aria-describedby={hint ? `${props.id}-hint` : undefined} {...props} />
    </div>
  );
}

export function Checkbox({ children, ...props }: Omit<React.ComponentProps<"input">, "type">) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0 accent-foreground" {...props} />
      <span className="min-w-0 break-words">{children}</span>
    </label>
  );
}

export function PassOn({ requestId, teams, current, next }: { requestId: string; teams: Option[]; current: string | null; next: { teamId: string; why: string } | null }) {
  const others = teams.filter((team) => team.id !== current);
  return (
    <FormDialog trigger="Pass on" title="Pass on this request" action={passRequest} submit="Pass on">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="teamId">Team</Label>
        <Select id="teamId" name="teamId" required defaultValue={next?.teamId ?? ""}>
          <option value="" disabled>Choose a team</option>
          {others.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </Select>
      </div>
      <TextArea id="why" name="why" label="What should they know?" required maxLength={5000} />
      {current && <Checkbox name="wrong">It came to the wrong team</Checkbox>}
    </FormDialog>
  );
}

export function AddNote({ requestId }: { requestId: string }) {
  return (
    <FormDialog trigger="Add note" title="Add a note" action={addRequestNote} submit="Add note" wide>
      <input type="hidden" name="requestId" value={requestId} />
      <TextArea id="note" name="note" label="Note" hint="Only your company sees this. Asbuilt learns from it, so include the rule or price list you used." className="min-h-40" required maxLength={5000} />
    </FormDialog>
  );
}

export function MarkWrong({ requestId }: { requestId: string }) {
  return (
    <FormDialog trigger="This answer is wrong" title="Mark the answer as wrong" action={markWrong} submit="Mark as wrong">
      <input type="hidden" name="requestId" value={requestId} />
      <p>The request opens again for you to put right. Asbuilt stops answering this kind of request alone until it has earned it again.</p>
      <TextArea id="why" name="why" label="What is wrong?" required minLength={5} maxLength={500} />
    </FormDialog>
  );
}

export function UseRecipe({ requestId, recipes }: { requestId: string; recipes: Option[] }) {
  return (
    <FormDialog trigger="Use a recipe" title="Prepare the answer with a recipe" action={prepareAnswer} submit="Prepare answer">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="recipeId">Recipe</Label>
        <Select id="recipeId" name="recipeId" required defaultValue="">
          <option value="" disabled>Choose a recipe</option>
          {recipes.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}
        </Select>
      </div>
    </FormDialog>
  );
}

/** A prepared answer can arrive or change while the page is open. It never replaces what someone has typed. */
export function AnswerForm({ requestId, prepared, busy, children }: { requestId: string; prepared: string; busy: boolean; children?: React.ReactNode }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <ActionForm action={sendAnswer} className="flex flex-col gap-4">
      {(pending) => (
        <>
          <input type="hidden" name="requestId" value={requestId} />
          <Textarea name="answer" aria-label="Answer to the customer" className="min-h-56" required maxLength={20_000} value={typed ?? prepared} onChange={(event) => setTyped(event.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || busy} aria-busy={pending}>Send answer</Button>
            {children}
          </div>
        </>
      )}
    </ActionForm>
  );
}
