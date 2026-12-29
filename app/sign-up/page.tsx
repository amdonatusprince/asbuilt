import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/account-form";
import { getUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Create workspace" };

export default async function AccountPage() {
  if (await getUser()) redirect("/work");
  return <SignUpForm />;
}
