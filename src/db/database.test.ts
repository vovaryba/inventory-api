import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { expect, onTestFinished, test } from "vitest";
import { openDatabase, type Database } from "./database.ts";

function open(path: string): Database {
  const db = openDatabase(path);
  onTestFinished(() => {
    db.$client.close();
  });
  return db;
}

test("answers a query", () => {
  const db = open(":memory:");

  expect(db.get(sql`SELECT 1 AS ok`)).toEqual({ ok: 1 });
});

test("applies migrations", () => {
  const db = open(":memory:");

  // Drizzle creates this table when it runs migrations, even if there are none.
  expect(
    db.get(
      sql`SELECT name FROM sqlite_master WHERE name = '__drizzle_migrations'`,
    ),
  ).toEqual({ name: "__drizzle_migrations" });
});

test("creates a database file in a new folder, with WAL and foreign keys on", () => {
  const root = mkdtempSync(join(tmpdir(), "inventory-api-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "new", "folder", "inventory.db");

  const db = open(path);

  expect(existsSync(path)).toBe(true);
  expect(db.get(sql`PRAGMA journal_mode`)).toEqual({ journal_mode: "wal" });
  expect(db.get(sql`PRAGMA foreign_keys`)).toEqual({ foreign_keys: 1 });
});
