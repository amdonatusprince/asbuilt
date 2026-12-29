import { timingSafeEqual } from "node:crypto";
import { env } from "@/lib/server/env";
import { recover } from "@/lib/server/requests";
import { keyedHash } from "@/lib/server/session";

export const maxDuration = 300;

/** A scheduler calls this where the server sleeps between visits, as on Vercel. It sends CRON_SECRET. */
export async function GET(request: Request) {
  const given = keyedHash(request.headers.get("authorization") ?? ""), wanted = keyedHash(`Bearer ${env.CRON_SECRET}`);
  if (!env.CRON_SECRET || !timingSafeEqual(Buffer.from(given), Buffer.from(wanted))) return new Response(null, { status: 401 });
  await recover();
  return new Response("ok");
}
