"use client";

import Image from "next/image";
import Link from "next/link";
import { createWorkspace, forgotPassword, joinWorkspace, resetPassword, sendCodeAgain, signIn, verifyEmail } from "@/app/actions";
import { ActionButton, ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { RecipeDrawing } from "@/components/recipe-drawing";
import { Redline } from "@/components/redline";
import { Button } from "@/components/ui/button";

const logo = <Image src="/brand/asbuilt-logo-white.svg" alt="Asbuilt" width={127} height={32} priority unoptimized />;

/** The frame around every signed-out form. */
export function AccountPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="grid flex-1 grid-rows-[auto_1fr] lg:grid-cols-2 lg:grid-rows-1">
      <div className="flex flex-col gap-8 bg-background px-4 pt-4 pb-10 md:px-8 md:pb-16 lg:order-last lg:p-12">
        <Link href="/" className="flex h-11 items-center self-start lg:hidden">{logo}</Link>
        <div className="flex w-full max-w-md flex-1 flex-col justify-center gap-6 lg:mx-auto">
          <h1 className="mb-2 min-w-0 font-serif text-statement text-balance break-words">{title}</h1>
          {children}
        </div>
      </div>
      <div className="flex min-h-80 flex-col gap-6 px-4 py-8 md:px-8 lg:p-12">
        <Link href="/" className="hidden h-11 items-center self-start lg:flex">{logo}</Link>
        <RecipeDrawing view="wide" className="h-auto w-full lg:hidden" />
        <div className="relative hidden lg:block lg:flex-1"><RecipeDrawing view="tall" className="absolute inset-0 size-full" /></div>
        <p className="font-serif text-statement max-lg:order-first">Correct a mistake <Redline from="every time" to="once" delay={0.4} /></p>
      </div>
    </main>
  );
}

function Form({ action, submit, children }: { action: React.ComponentProps<typeof ActionForm>["action"]; submit: string; children: React.ReactNode }) {
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      {(pending) => (
        <>
          {children}
          <Button type="submit" className="mt-2" disabled={pending} aria-busy={pending}>{submit}</Button>
        </>
      )}
    </ActionForm>
  );
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="flex h-11 items-center self-start underline underline-offset-4">{children}</Link>;
}

const Email = () => <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} />;
const Name = () => <Field label="Your name" name="name" autoComplete="name" required maxLength={80} />;
const NewPassword = ({ label = "Password (12 characters or more)" }: { label?: string }) => (
  <Field label={label} name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={200} />
);
const Code = () => <Field label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" required maxLength={12} />;

function CodeNote({ email, saved }: { email: string; saved: boolean }) {
  return (
    <p className="break-words text-muted-foreground">
      {saved ? "Email isn't set up on this computer. The code is in the project file .mail/latest.txt." : `Enter the code sent to ${email}.`}
    </p>
  );
}
const SendAgain = () => <ActionButton action={sendCodeAgain} variant="outline">Send a new code</ActionButton>;

export function SignUpForm() {
  return (
    <AccountPage title="Create workspace">
      <Form action={createWorkspace} submit="Continue">
        <Field label="Company name" name="workspace" autoComplete="organization" required maxLength={80} />
        <Name /><Email /><NewPassword />
      </Form>
      <TextLink href="/sign-in">Sign in to an existing workspace</TextLink>
    </AccountPage>
  );
}

export function SignInForm() {
  return (
    <AccountPage title="Sign in">
      <Form action={signIn} submit="Sign in">
        <Email />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required maxLength={200} />
      </Form>
      <div className="flex flex-wrap justify-between gap-x-6">
        <TextLink href="/forgot-password">Forgot password</TextLink>
        <TextLink href="/sign-up">Create a workspace</TextLink>
      </div>
    </AccountPage>
  );
}

export function VerifyForm(note: { email: string; saved: boolean }) {
  return (
    <AccountPage title="Check your email">
      <CodeNote {...note} />
      <Form action={verifyEmail} submit="Create workspace"><Code /></Form>
      <SendAgain />
      <TextLink href="/sign-up">Use a different email</TextLink>
    </AccountPage>
  );
}

export function ForgotForm() {
  return (
    <AccountPage title="Forgot password">
      <Form action={forgotPassword} submit="Send code"><Email /></Form>
      <TextLink href="/sign-in">Back to sign in</TextLink>
    </AccountPage>
  );
}

export function ResetForm({ email, saved }: { email: string; saved: boolean }) {
  return (
    <AccountPage title="Choose a new password">
      <p className="break-words text-muted-foreground">
        If {email} has an account, a code is on its way.{saved && " Email isn't set up on this computer, so look in the project file .mail/latest.txt."}
      </p>
      <Form action={resetPassword} submit="Save password"><Code /><NewPassword label="New password (12 characters or more)" /></Form>
      <SendAgain />
      <TextLink href="/forgot-password">Use a different email</TextLink>
    </AccountPage>
  );
}

export function JoinForm({ token, email, workspace }: { token: string; email: string; workspace: string }) {
  return (
    <AccountPage title={`Join ${workspace}`}>
      <p className="break-words text-muted-foreground">You&apos;ll sign in as {email}.</p>
      <Form action={joinWorkspace} submit="Join workspace">
        <input type="hidden" name="token" value={token} />
        <Name /><NewPassword />
      </Form>
    </AccountPage>
  );
}
