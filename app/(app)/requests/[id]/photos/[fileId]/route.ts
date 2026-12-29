import { getPhoto } from "@/lib/server/requests";
import { getUser } from "@/lib/server/session";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const [user, { id, fileId }] = await Promise.all([getUser(), params]);
  const photo = user && (await getPhoto(user, id, fileId));
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.content), { headers: { "content-type": photo.type, "content-disposition": "inline" } });
}
