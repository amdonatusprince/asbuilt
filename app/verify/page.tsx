import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { VerifyForm } from "@/components/account-form";
import { pendingEmail } from "@/lib/server/codes";
import { savesMail } from "@/lib/server/mail";

export const metadata: Metadata = { title: "Check your email" };

export default async function CodePage() {
  const email = await pendingEmail("signup");
  if (!email) redirect("/sign-up");
  return <VerifyForm email={email} saved={savesMail} />;
}
