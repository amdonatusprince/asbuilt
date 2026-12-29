import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, COST, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await derive(password, salt)).toString("base64url")}`;
}

// Checked when the email is unknown, so both answers take the same time.
const nobody = hashPassword(randomBytes(16).toString("hex"));

export async function checkPassword(password: string, stored: string | null | undefined) {
  const [salt, key] = (stored ?? (await nobody)).split(".").map((part) => Buffer.from(part, "base64url"));
  const same = timingSafeEqual(await derive(password, salt), key);
  return same && !!stored;
}
