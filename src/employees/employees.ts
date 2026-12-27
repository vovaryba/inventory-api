import type { Database } from "../db/database.ts";
import { employees } from "../db/schema.ts";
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
  // Count characters, not UTF-16 units: an emoji is one character.
  const passwordLength = [...password].length;
  if (passwordLength < 12 || passwordLength > 128) {
    throw new Error("Password must have 12 to 128 characters");
  }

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

/** Returns the username as it is stored, or undefined if it breaks the format rules. */
export function normalizeUsername(username: string): string | undefined {
  return /^[A-Za-z0-9._-]{3,32}$/.test(username)
    ? username.toLowerCase()
    : undefined;
}
