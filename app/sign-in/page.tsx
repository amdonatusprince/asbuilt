import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/account-form";
import { getUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function AccountPage() {
  if (await getUser()) redirect("/work");
  return <SignInForm />;
}
