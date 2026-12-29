import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { connect, LOCAL } from "../db/client";

try {
  process.loadEnvFile(".env");
} catch {
  // Hosted environments set variables directly.
}
const url = process.env.TURSO_DATABASE_URL || LOCAL;
const client = connect(url, process.env.TURSO_AUTH_TOKEN);
if (url.startsWith("file:")) await client.execute("PRAGMA journal_mode = WAL");
await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
// Turso and SQLite only tidy up after deletions when this is on.
const [row] = (await client.execute("select foreign_keys as on_ from pragma_foreign_keys")).rows;
client.close();
if (Number(row.on_) !== 1) throw new Error("Foreign keys are off in this database. Turn them on before using it.");
console.log("The database is up to date.");
