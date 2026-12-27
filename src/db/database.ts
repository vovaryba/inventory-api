import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const migrationsFolder = join(import.meta.dirname, "../../drizzle");

export type Database = ReturnType<typeof openDatabase>;

/** Opens the SQLite database at `path`, creating it if needed, and applies pending migrations. */
export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const client = new BetterSqlite3(path);
  try {
    client.pragma("journal_mode = WAL");

    const db = drizzle({ client });
    // Migrations may rebuild a table by dropping it. With foreign keys on, that
    // would cascade to the rows that reference it, so turn them on afterwards.
    client.pragma("foreign_keys = OFF");
    migrate(db, { migrationsFolder });
    client.pragma("foreign_keys = ON");
    return db;
  } catch (error) {
    client.close();
    throw error;
  }
}
