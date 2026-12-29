import { env } from "@/lib/server/env";
import { UserError } from "@/lib/server/errors";
import { isId } from "@/lib/server/queries";
import { limit } from "@/lib/server/rate-limit";
import { addStep, MAX_IMAGE } from "@/lib/server/recordings";
import { getUser } from "@/lib/server/session";

/** Takes one screen from the recorder. A plain request, so it doesn't hold up clicks in the app. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get("origin") !== new URL(env.APP_URL).origin) return new Response(null, { status: 403 });
  const [user, { id }] = await Promise.all([getUser(), params]);
  if (!user) return new Response(null, { status: 401 });
  if (!isId(id)) return new Response(null, { status: 404 });
  // Checked before reading, so a huge upload is never held in memory.
  const size = Number(request.headers.get("content-length"));
  if (!size || size > MAX_IMAGE) return new Response(null, { status: 413 });
  try {
    await limit(`screen:${user.id}`, 90, 60);
    return Response.json({ id: await addStep(user, id, { image: Buffer.from(await request.arrayBuffer()) }) });
  } catch (error) {
    if (error instanceof UserError) return Response.json({ message: error.message }, { status: 409 });
    console.error("Screen not saved", error instanceof Error ? error.name : "unknown");
    return new Response(null, { status: 500 });
  }
}
