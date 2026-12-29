import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createClient, LibsqlError, type Client, type Transaction } from "@libsql/client";

/** A file on this computer, or a Turso address such as libsql://name.turso.io. */
export const LOCAL = "file:.data/asbuilt.db";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const isBusy = (error: unknown) => error instanceof LibsqlError && error.code.startsWith("SQLITE_BUSY");

/**
 * SQLite and Turso let one writer in at a time. Writers wait in line here, so within one server they never collide.
 * Another server can still hold the database for a moment, so a busy start is tried again.
 */
export function connect(url: string, authToken?: string): Client {
  if (url.startsWith("file:")) mkdirSync(dirname(url.slice(5)), { recursive: true });
  const client = createClient({ url, authToken });
  let last = Promise.resolve();
  const turn = async () => {
    const before = last;
    let done = () => {};
    last = new Promise<void>((resolve) => { done = resolve; });
    await before;
    return done;
  };
  const patiently = async <T>(run: () => Promise<T>): Promise<T> => {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await run();
      } catch (error) {
        if (!isBusy(error) || attempt === 8) throw error;
        await pause(attempt * 40 + Math.random() * 60);
      }
    }
  };
  const execute = client.execute.bind(client) as (...input: unknown[]) => ReturnType<Client["execute"]>;
  const transaction = client.transaction.bind(client);

  client.execute = (async (...input: unknown[]) => {
    const first = input[0] as string | { sql: string };
    if (/^\s*select\b/i.test(typeof first === "string" ? first : first.sql)) return execute(...input);
    const done = await turn();
    try {
      return await patiently(() => execute(...input));
    } finally {
      done();
    }
  }) as Client["execute"];

  client.transaction = async () => {
    const done = await turn();
    let tx: Transaction;
    try {
      tx = await patiently(() => transaction("write"));
    } catch (error) {
      done();
      throw error;
    }
    for (const end of ["commit", "rollback"] as const) {
      const run = tx[end].bind(tx);
      tx[end] = async () => {
        try {
          await run();
        } finally {
          tx.close();
          done();
        }
      };
    }
    return tx;
  };
  return client;
}
