import "server-only";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { WorkError } from "@/lib/engine/types";
import { visitorAddress } from "./address";
import { isAppSlug } from "./composio";
import { env } from "./env";
import { UserError } from "./errors";
import { limit } from "./rate-limit";
import { keyedHash, requireUser, type CurrentUser } from "./session";

export const id = z.uuid();
export const app = z.string().refine(isAppSlug);
/** Invisible and direction-changing characters can make text read differently from what it says. */
export const text = (label: string, min: number, max: number) =>
  z.string({ error: `Enter the ${label}.` })
    .transform((value) => value.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim())
    .pipe(z.string().min(min, min > 1 ? `The ${label} needs at least ${min} characters.` : `Enter the ${label}.`).max(max, `The ${label} is too long.`));
/** Like text, but keeps line breaks. */
export const prose = (label: string, max: number) =>
  z.string().transform((value) => value.replace(/\r\n?/g, "\n").replace(/[\p{Cf}\u0000-\u0008\u000b-\u001f]+/gu, " ").trim()).pipe(z.string().max(max, `The ${label} is too long.`));

export function failed(error: unknown): ActionResult {
  if (error instanceof UserError || error instanceof WorkError) return { ok: false, message: error.message };
  // Database errors repeat what people typed, so only the kind is logged.
  const cause = error instanceof Error ? (error.cause as { code?: string } | undefined) : undefined;
  console.error("Action failed", error instanceof Error ? error.name : typeof error, cause?.code ?? "");
  return { ok: false, message: "Something went wrong. Try again." };
}

export function read<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  // Our own messages end in a full stop. Anything else is a malformed request.
  throw new UserError(issue?.message.endsWith(".") ? issue.message : "Check the form and try again.");
}

/** Every signed-in change passes here: who, how often, valid input, then a safe message. */
export async function change<T>(schema: z.ZodType<T>, value: unknown, run: (user: CurrentUser, input: T) => Promise<string>): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await limit(`change:${user.workspaceId}`, 60, 60);
    const message = await run(user, read(schema, value));
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (error) {
    return failed(error);
  }
}

export async function limitVisitor(action: string, max: number) {
  if (env.TRUST_PROXY !== "true") return;
  const address = visitorAddress((await headers()).get("x-forwarded-for"));
  if (address) await limit(`${action}:${keyedHash(address)}`, max, 600);
}

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address."));

/** Gemini costs money and is shared, so each workspace has a ceiling. */
export const limitGemini = (user: CurrentUser) => limit(`gemini:${user.workspaceId}`, 200, 3600);
