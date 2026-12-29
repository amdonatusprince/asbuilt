import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll } from "vitest";
import { connect } from "@/db/client";

const folder = mkdtempSync(join(tmpdir(), "asbuilt-test-"));
process.env.TURSO_DATABASE_URL = `file:${folder}/test.db`;
const client = connect(process.env.TURSO_DATABASE_URL);
await client.execute("PRAGMA journal_mode = WAL");
await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
client.close();
afterAll(() => rmSync(folder, { recursive: true, force: true }));
