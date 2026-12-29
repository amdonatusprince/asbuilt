import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetForm } from "@/components/account-form";
import { pendingEmail } from "@/lib/server/codes";
import { savesMail } from "@/lib/server/mail";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function CodePage() {
  const email = await pendingEmail("reset");
  if (!email) redirect("/forgot-password");
  return <ResetForm email={email} saved={savesMail} />;
}
