"use client";

import { connectApp } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import type { AppMethod } from "@/lib/server/composio";

/** Anything typed here goes to Composio. Asbuilt does not store it. */
export function ConnectForm({ app, name, method, again }: { app: string; name: string; method: AppMethod; again: boolean }) {
  return (
    <ActionForm action={connectApp} className="flex flex-col gap-4 sm:max-w-md">
      {(pending) => (
        <>
          <input type="hidden" name="app" value={app} />
          <input type="hidden" name="mode" value={method.mode} />
          {method.fields.map((field) => (
            <Field key={field.name} label={field.label} name={`field.${field.name}`} type={field.secret ? "password" : "text"} autoComplete="off" required />
          ))}
          <Button type="submit" variant={again ? "outline" : "default"} className="self-start" disabled={pending} aria-busy={pending}>
            {again ? "Connect another account" : `Connect ${name}`}
          </Button>
        </>
      )}
    </ActionForm>
  );
}
