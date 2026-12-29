import { after } from "next/server";
import { handle, pulse, stuck } from "@/lib/server/requests";
import { getUser } from "@/lib/server/session";

export const maxDuration = 300;

/** Open pages ask this every few seconds. It also picks up any request whose reading was cut off. */
export async function GET() {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  after(async () => { for (const id of await stuck(user.workspaceId)) await handle(id); });
  return new Response(await pulse(user));
}
