import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { customType } from "drizzle-orm/sqlite-core";

/**
 * Each company's content is encrypted with its own key before it reaches the database.
 * The keys come from ENCRYPTION_KEY, which is never stored in the database, so a stolen copy of the database can't be read.
 * Layout: which main key (1 byte), workspace (16), nonce (12), tag (16), content.
 */
const HEAD = 45;
const keys = new Map<string, Buffer>();
/** On a developer's computer SESSION_SECRET stands in until ENCRYPTION_KEY is set. Content saved before then still opens afterwards. */
const OWN = 1;
const LOCAL = 2;
const main = () => (process.env.ENCRYPTION_KEY ? OWN : LOCAL);

function keyOf(workspaceId: string, use: "content" | "lookup", from: number) {
  const name = `${from}:${use}:${workspaceId}`;
  let key = keys.get(name);
  if (!key) {
    if (from === LOCAL && process.env.APP_URL?.startsWith("https://")) throw new Error("ENCRYPTION_KEY is missing");
    const master = (from === OWN ? process.env.ENCRYPTION_KEY : process.env.SESSION_SECRET) ?? "";
    if (master.length < 32) throw new Error("The encryption key is missing or too short");
    key = Buffer.from(hkdfSync("sha256", master, workspaceId, `asbuilt ${use} v1`, 32));
    if (keys.size > 5000) keys.clear();
    keys.set(name, key);
  }
  return key;
}

class Sealed { constructor(readonly workspaceId: string, readonly value: unknown) {} }

/** Says whose key to use. Saving content without this fails, so it can't be stored unencrypted by mistake. */
export const seal = <T>(workspaceId: string, value: T) => new Sealed(workspaceId, value) as unknown as T;

const uuidBytes = (id: string) => Buffer.from(id.replaceAll("-", ""), "hex");
const uuidText = (bytes: Buffer) => bytes.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");

export function encrypt(workspaceId: string, column: string, content: Buffer) {
  const owner = uuidBytes(workspaceId);
  if (owner.length !== 16) throw new Error("Not a workspace");
  const from = main();
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(workspaceId, "content", from), nonce);
  // Binds the content to its company and column, so it can't be moved somewhere else and still open.
  cipher.setAAD(Buffer.concat([owner, Buffer.from(column)]));
  const body = Buffer.concat([cipher.update(content), cipher.final()]);
  return Buffer.concat([Buffer.from([from]), owner, nonce, cipher.getAuthTag(), body]);
}

export function decrypt(column: string, sealed: Buffer) {
  if ((sealed[0] !== OWN && sealed[0] !== LOCAL) || sealed.length < HEAD) throw new Error("This content isn't encrypted as expected");
  const owner = sealed.subarray(1, 17);
  const decipher = createDecipheriv("aes-256-gcm", keyOf(uuidText(owner), "content", sealed[0]), sealed.subarray(17, 29), { authTagLength: 16 });
  decipher.setAAD(Buffer.concat([owner, Buffer.from(column)]));
  decipher.setAuthTag(sealed.subarray(29, HEAD));
  return Buffer.concat([decipher.update(sealed.subarray(HEAD)), decipher.final()]);
}

const column = <T>(name: string, toBytes: (value: T) => Buffer, fromBytes: (bytes: Buffer) => T) =>
  customType<{ data: T; driverData: Buffer | ArrayBuffer }>({
    dataType: () => "blob",
    toDriver(value) {
      if (!(value instanceof Sealed)) throw new Error(`${name} must be sealed before it is saved`);
      return encrypt(value.workspaceId, name, toBytes(value.value as T));
    },
    fromDriver: (bytes) => fromBytes(decrypt(name, Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes))),
  })(name);

export const sealedText = (name: string) => column<string>(name, (value) => Buffer.from(value, "utf8"), (bytes) => bytes.toString("utf8"));
export const sealedJson = <T>(name: string) => column<T>(name, (value) => Buffer.from(JSON.stringify(value), "utf8"), (bytes) => JSON.parse(bytes.toString("utf8")) as T);
export const sealedBytes = (name: string) => column<Buffer>(name, (value) => value, (bytes) => bytes);

/** Lets the database keep names unique without being able to read them. */
export const lookup = (workspaceId: string, text: string) => createHmac("sha256", keyOf(workspaceId, "lookup", main())).update(text).digest("base64url");
