import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, isNotNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { sessions, users, workspaces } from "@/db/schema";
import { env } from "./env";

const secure = env.APP_URL.startsWith("https://");
// The __Host- prefix stops a sibling subdomain from setting this cookie.
const COOKIE = secure ? "__Host-asbuilt" : "asbuilt";
export const SESSION_DAYS = 7;

export type CurrentUser = {
  id: string;
  name: string;
  role: "engineer" | "lead";
  workspaceId: string;
  workspaceName: string;
};

export function keyedHash(value: string) {
  return createHmac("sha256", env.SESSION_SECRET).update(value).digest("base64url");
}

export async function startSession(userId: string) {
  await endSession();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({ tokenHash: keyedHash(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", expires: expiresAt });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return;
  await db.delete(sessions).where(eq(sessions.tokenHash, keyedHash(token)));
  store.delete({ name: COOKIE, path: "/", secure });
}

export const getUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const [row] = await db
    .select({ id: users.id, name: users.name, role: users.role, workspaceId: workspaces.id, workspaceName: workspaces.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(workspaces, eq(workspaces.id, users.workspaceId))
    .where(and(eq(sessions.tokenHash, keyedHash(token)), gt(sessions.expiresAt, new Date()), isNotNull(users.email)));
  return row ?? null;
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  return user;
}
