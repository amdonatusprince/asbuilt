import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForgotForm } from "@/components/account-form";
import { getUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Forgot password" };

export default async function AccountPage() {
  if (await getUser()) redirect("/work");
  return <ForgotForm />;
}
