import { eq, sql } from "drizzle-orm";
import type { SQLiteUpdateSetSource } from "drizzle-orm/sqlite-core";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import { hashPassword } from "./passwords.ts";

export interface Credentials {
  username: string;
  password: string;
}

/** Creates an employee. Throws an error with a readable reason if a rule is broken. */
export async function createEmployee(
  db: Database,
  { username, password }: Credentials,
) {
  const storedUsername = normalizeUsername(username);
  if (storedUsername === undefined) {
    throw new Error(
      "Username must have 3 to 32 characters: Latin letters, digits, '.', '_' and '-'",
    );
  }
  checkPassword(password);

  const passwordHash = await hashPassword(password);
  const employee = db
    .insert(employees)
    .values({ username: storedUsername, passwordHash, createdAt: new Date() })
    .onConflictDoNothing({ target: employees.username })
    .returning({ id: employees.id, username: employees.username })
    .get();
  // Drizzle types the row as always present, but a conflict returns none.
  if ((employee as typeof employee | undefined) === undefined) {
    throw new Error(`Username "${storedUsername}" is already taken`);
  }
  return employee;
}

/**
 * Replaces an employee's password and ends all their sessions. Does not activate
 * a deactivated employee. Throws an error with a readable reason if a rule is broken.
 */
export async function setPassword(
  db: Database,
  { username, password }: Credentials,
) {
  checkPassword(password);
  const passwordHash = await hashPassword(password);
  return db.transaction((tx) => {
    const employee = updateEmployee(tx, username, { passwordHash });
    tx.delete(sessions).where(eq(sessions.employeeId, employee.id)).run();
    return employee;
  });
}

/**
 * Takes away an employee's access and ends all their sessions. Changes nothing
 * if they are already deactivated. Throws an error if they do not exist.
 */
export function deactivateEmployee(db: Database, username: string) {
  return db.transaction((tx) => {
    const employee = updateEmployee(tx, username, {
      deactivatedAt: sql`coalesce(${employees.deactivatedAt}, ${Date.now()})`,
    });
    tx.delete(sessions).where(eq(sessions.employeeId, employee.id)).run();
    return employee;
  });
}

/**
 * Lets a deactivated employee log in again with their existing password. Changes
 * nothing if they are already active. Throws an error if they do not exist.
 */
export function activateEmployee(db: Database, username: string) {
  return updateEmployee(db, username, { deactivatedAt: null });
}

/** Returns the username as it is stored, or undefined if it breaks the format rules. */
export function normalizeUsername(username: string): string | undefined {
  return /^[A-Za-z0-9._-]{3,32}$/.test(username)
    ? username.toLowerCase()
    : undefined;
}

function checkPassword(password: string) {
  // Count characters, not UTF-16 units: an emoji is one character.
  const length = [...password].length;
  if (length < 12 || length > 128) {
    throw new Error("Password must have 12 to 128 characters");
  }
}

/** Throws an error with a readable reason if the employee does not exist. */
function updateEmployee(
  db: Pick<Database, "update">,
  username: string,
  changes: SQLiteUpdateSetSource<typeof employees>,
) {
  const employee = db
    .update(employees)
    .set(changes)
    // A username that breaks the format rules is as unknown as any other.
    .where(eq(employees.username, normalizeUsername(username) ?? ""))
    .returning({
      id: employees.id,
      username: employees.username,
      deactivatedAt: employees.deactivatedAt,
    })
    .get();
  // Drizzle types the row as always present, but no match returns none.
  if ((employee as typeof employee | undefined) === undefined) {
    throw new Error(`Employee "${username}" does not exist`);
  }
  return employee;
}
