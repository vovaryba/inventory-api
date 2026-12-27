import { randomBytes } from "node:crypto";
import { and, eq, isNull, lte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import { normalizeUsername, type Credentials } from "../employees/employees.ts";
import { verifyPassword } from "../employees/passwords.ts";
import { hashToken } from "./sessions.ts";

const sessionDurationMs = 12 * 60 * 60 * 1000;

/** Starts a new session. Returns undefined if the credentials are wrong. */
export async function login(
  db: Database,
  { username, password }: Credentials,
): Promise<{ token: string; expiresAt: Date } | undefined> {
  const employee = findActiveEmployee(db, username);
  // Runs for an unknown or deactivated employee too, so that response time does not reveal who exists.
  const verified = await verifyPassword(password, employee?.passwordHash);
  if (employee === undefined || !verified) {
    return undefined;
  }

  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = new Date(now + sessionDurationMs);
  const created = db.transaction(
    (tx) => {
      // The employee may have been deactivated or given a new password during the check.
      const current = findActiveEmployee(tx, username);
      if (current?.passwordHash !== employee.passwordHash) {
        return false;
      }
      tx.delete(sessions)
        .where(lte(sessions.expiresAt, new Date(now)))
        .run();
      tx.insert(sessions)
        .values({
          tokenHash: hashToken(token),
          employeeId: employee.id,
          expiresAt,
        })
        .run();
      return true;
    },
    // Lock before the read. Otherwise a command that writes between the read and
    // the first write here would make that write fail.
    { behavior: "immediate" },
  );
  return created ? { token, expiresAt } : undefined;
}

function findActiveEmployee(db: Pick<Database, "select">, username: string) {
  const storedUsername = normalizeUsername(username);
  if (storedUsername === undefined) {
    return undefined;
  }
  return db
    .select()
    .from(employees)
    .where(
      and(
        eq(employees.username, storedUsername),
        isNull(employees.deactivatedAt),
      ),
    )
    .get();
}
