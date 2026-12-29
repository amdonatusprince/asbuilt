import "server-only";
import { z } from "zod";
import { LOCAL } from "@/db/client";

const schema = z.object({
  /** A Turso address, or a file while developing. */
  TURSO_DATABASE_URL: z.string().regex(/^(libsql|https|file):/).default(LOCAL),
  TURSO_AUTH_TOKEN: z.string().optional(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  /** Every company's own key is made from this one. Losing it makes their content unreadable. */
  ENCRYPTION_KEY: z.string().min(32).optional(),
  /** Lets a scheduler call /recover. That address is closed without it. */
  CRON_SECRET: z.string().min(32).optional().or(z.literal("").transform(() => undefined)),
  /** A project key from the Composio dashboard. Connections stay empty without it. */
  COMPOSIO_API_KEY: z.string().optional(),
  /** Reads documents, watches recordings and writes drafts. */
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_FAST_MODEL: z.string().default("gemini-helium"),
  GEMINI_DEEP_MODEL: z.string().default("gemini-4-neon"),
  GEMINI_BASE_URL: z.url().default("https://generativelanguage.googleapis.com"),
  /** Any mail service, such as smtps://user:password@host:465. */
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  APP_URL: z.url().default("http://localhost:3000"),
  /** Set only when a proxy you control adds the last X-Forwarded-For entry. */
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
})
  // Files don't last on Vercel, so the hosted app must use Turso.
  .refine((value) => !process.env.VERCEL || (!value.TURSO_DATABASE_URL.startsWith("file:") && value.TURSO_AUTH_TOKEN), { path: ["TURSO_DATABASE_URL"] })
  .refine((value) => !value.SMTP_URL || value.EMAIL_FROM, { path: ["EMAIL_FROM"] })
  // On a public address the key must be its own secret, kept apart from the one that signs sessions.
  .refine((value) => !value.APP_URL.startsWith("https://") || (value.ENCRYPTION_KEY && value.ENCRYPTION_KEY !== value.SESSION_SECRET), { path: ["ENCRYPTION_KEY"] });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names only. Values could be secrets.
  throw new Error(`Check these environment variables: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}
export const env = parsed.data;
