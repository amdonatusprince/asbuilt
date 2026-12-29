import type { Metadata } from "next";
import { AccountPage, JoinForm, TextLink } from "@/components/account-form";
import { getInvite, INVITE_GONE } from "@/lib/server/team";

// The link is a key, so it is kept out of search engines and other sites.
export const metadata: Metadata = { title: "Join workspace", robots: { index: false }, referrer: "no-referrer" };

export default async function Join({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await getInvite(token);
  if (!invite) return <AccountPage title="Invite not available"><p>{INVITE_GONE}</p><TextLink href="/sign-in">Sign in</TextLink></AccountPage>;
  return <JoinForm token={token} {...invite} />;
}
