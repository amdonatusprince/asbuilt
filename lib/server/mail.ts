import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "./env";
import { UserError } from "./errors";

/** Without a mail service, development saves each email in this folder. Production refuses instead. */
const FOLDER = ".mail";
export const savesMail = !env.SMTP_URL && process.env.NODE_ENV === "development";

let shared: Transporter | undefined;
function transport(url: string) {
  const { protocol, hostname } = new URL(url);
  const local = ["localhost", "127.0.0.1"].includes(hostname);
  return (shared ??= nodemailer.createTransport({
    url, requireTLS: protocol === "smtp:" && !local, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 8000,
  } as Parameters<typeof nodemailer.createTransport>[0]));
}

export function requireMail() {
  if (!env.SMTP_URL && !savesMail) throw new UserError("Email isn't set up yet, so no code can be sent.");
}

export async function sendMail(message: { to: string; subject: string; text: string }) {
  requireMail();
  if (!env.SMTP_URL) {
    await mkdir(FOLDER, { recursive: true, mode: 0o700 });
    await writeFile(`${FOLDER}/latest.txt`, `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`, { mode: 0o600 });
    return;
  }
  try {
    await transport(env.SMTP_URL).sendMail({ from: env.EMAIL_FROM, ...message });
  } catch (error) {
    // The full error can hold the address and the login.
    console.error("Email failed", (error as { code?: string } | null)?.code ?? "unknown");
    throw new UserError("The email couldn't be sent. Try again.");
  }
}
