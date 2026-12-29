import "server-only";
import type { Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { env } from "@/lib/server/env";
import { connect } from "./client";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { client?: Client };
const client = globalForDb.client ?? connect(env.TURSO_DATABASE_URL, env.TURSO_AUTH_TOKEN);
if (process.env.NODE_ENV !== "production") globalForDb.client = client;

/** Every transaction takes the write lock as it starts, so what it reads can't change before it writes. */
export const db = drizzle(client, { schema });
export type Database = typeof db;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Queryable = Database | Tx;
