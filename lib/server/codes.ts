import "server-only";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { emailCodes, users, type Signup } from "@/db/schema";
import { env } from "./env";
import { UserError } from "./errors";
import { requireMail, sendMail } from "./mail";
import { limit } from "./rate-limit";
import { keyedHash } from "./session";

const MINUTES = 15;
export const MAX_ATTEMPTS = 5;
const secure = env.APP_URL.startsWith("https://");
const COOKIE = secure ? "__Host-asbuilt-code" : "asbuilt-code";
type Purpose = "signup" | "reset";
type Row = typeof emailCodes.$inferSelect;

const expiry = () => new Date(Date.now() + MINUTES * 60_000);
const newCode = () => String(randomInt(1_000_000)).padStart(6, "0");
const hashCode = (tokenHash: string, code: string) => keyedHash(`code:${tokenHash}:${code}`);
const EXPIRED = "This code has expired. Ask for a new one.";

async function currentToken() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token && token.length <= 100 ? keyedHash(token) : null;
}

/** One limit for every kind of code, so nobody can flood an inbox or keep guessing. */
const limitEmail = (email: string) => limit(`code:${keyedHash(email)}`, 5, 3600);

async function open(purpose: Purpose, email: string, link: { signup?: Signup; userId?: string }) {
  requireMail();
  await limitEmail(email);
  await db.delete(emailCodes).where(lt(emailCodes.expiresAt, new Date()));
  const token = randomBytes(32).toString("base64url");
  const tokenHash = keyedHash(token);
  const code = newCode();
  const expiresAt = expiry();
  await db.insert(emailCodes).values({ tokenHash, purpose, email, codeHash: hashCode(tokenHash, code), expiresAt, ...link });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 3600 });
  return code;
}

/** Someone with an account is told so by email. The page looks the same to everyone. */
async function deliver(row: Pick<Row, "purpose" | "email" | "signup" | "userId">, code: string) {
  const end = `It works for ${MINUTES} minutes. If you didn't ask for it, ignore this email.`;
  if (row.purpose === "signup" && row.signup) {
    await sendMail({ to: row.email, subject: "Your Asbuilt code", text: `Your code to create a workspace is ${code}.\n\n${end}` });
  } else if (row.purpose === "signup") {
    await sendMail({ to: row.email, subject: "You already have an Asbuilt account", text: `Someone tried to create a workspace with this email, which already has an account.\n\nSign in: ${env.APP_URL}/sign-in\nForgot your password: ${env.APP_URL}/forgot-password` });
  } else if (row.userId) {
    await sendMail({ to: row.email, subject: "Your Asbuilt password code", text: `Your code to choose a new password is ${code}.\n\n${end}` });
  }
}

const findUser = async (email: string) => (await db.select({ id: users.id }).from(users).where(eq(users.email, email)))[0];

export async function sendSignupCode({ email, ...signup }: Signup & { email: string }) {
  const link = (await findUser(email)) ? undefined : signup;
  const code = await open("signup", email, { signup: link });
  await deliver({ purpose: "signup", email, signup: link ?? null, userId: null }, code);
}

/** Returns the sending step, so the caller can answer first. */
export async function sendResetCode(email: string) {
  const user = await findUser(email);
  const code = await open("reset", email, { userId: user?.id });
  return () => deliver({ purpose: "reset", email, signup: null, userId: user?.id ?? null }, code);
}

export async function resendCode() {
  const tokenHash = await currentToken();
  const [row] = tokenHash ? await db.select().from(emailCodes).where(eq(emailCodes.tokenHash, tokenHash)) : [];
  if (!row) throw new UserError("Start again to get a new code.");
  requireMail();
  await limitEmail(row.email);
  const code = newCode();
  await db.update(emailCodes).set({ codeHash: hashCode(row.tokenHash, code), attempts: 0, expiresAt: expiry() }).where(eq(emailCodes.tokenHash, row.tokenHash));
  await deliver(row, code);
}

/** The email this browser is waiting on, for the page to show. */
export async function pendingEmail(purpose: Purpose) {
  const tokenHash = await currentToken();
  if (!tokenHash) return null;
  const [row] = await db.select({ email: emailCodes.email }).from(emailCodes).where(and(eq(emailCodes.tokenHash, tokenHash), eq(emailCodes.purpose, purpose)));
  return row?.email ?? null;
}

/** Counts the attempt before comparing, so attempts made at the same moment all count. Each code works once. */
export async function takeCode(tokenHash: string, purpose: Purpose, code: string) {
  const mine = and(eq(emailCodes.tokenHash, tokenHash), eq(emailCodes.purpose, purpose));
  const [row] = await db
    .update(emailCodes)
    .set({ attempts: sql`${emailCodes.attempts} + 1` })
    .where(and(mine, lt(emailCodes.attempts, MAX_ATTEMPTS), gt(emailCodes.expiresAt, new Date())))
    .returning();
  if (!row) throw new UserError(EXPIRED);
  const same = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(hashCode(tokenHash, code)));
  // A row with nobody behind it answers like a wrong code.
  if (!same || !(row.signup || row.userId)) throw new UserError("The code is wrong.");
  const [used] = await db.delete(emailCodes).where(and(mine, eq(emailCodes.codeHash, row.codeHash))).returning();
  if (!used) throw new UserError(EXPIRED);
  return used;
}

export async function checkCode(purpose: Purpose, code: string) {
  const tokenHash = await currentToken();
  if (!tokenHash) throw new UserError(EXPIRED);
  const row = await takeCode(tokenHash, purpose, code);
  (await cookies()).delete({ name: COOKIE, path: "/", secure });
  return row;
}
