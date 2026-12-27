import { createHash, randomBytes } from "node:crypto";
import { eq, lte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";
import { normalizeUsername, type Credentials } from "../employees/employees.ts";
import { verifyPassword } from "../employees/passwords.ts";

const sessionDurationMs = 12 * 60 * 60 * 1000;

/** Starts a new session. Returns undefined if the credentials are wrong. */
export async function login(
  db: Database,
  { username, password }: Credentials,
): Promise<{ token: string; expiresAt: Date } | undefined> {
  const employee = findEmployee(db, username);
  // Runs for an unknown username too, so that response time does not reveal who exists.
  const verified = await verifyPassword(password, employee?.passwordHash);
  if (employee === undefined || !verified) {
    return undefined;
  }

  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = new Date(now + sessionDurationMs);
  db.transaction((tx) => {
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
  });
  return { token, expiresAt };
}

function findEmployee(db: Database, username: string) {
  const storedUsername = normalizeUsername(username);
  if (storedUsername === undefined) {
    return undefined;
  }
  return db
    .select()
    .from(employees)
    .where(eq(employees.username, storedUsername))
    .get();
}

// A fast hash is enough because the token is random.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}
