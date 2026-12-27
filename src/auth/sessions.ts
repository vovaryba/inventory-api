import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { employees, sessions } from "../db/schema.ts";

/** Finds the unexpired session of a token, together with its employee. */
export function findSession(db: Database, token: string) {
  return db
    .select({
      employee: { id: employees.id, username: employees.username },
      session: {
        tokenHash: sessions.tokenHash,
        expiresAt: sessions.expiresAt,
      },
    })
    .from(sessions)
    .innerJoin(employees, eq(sessions.employeeId, employees.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .get();
}

export function deleteSession(db: Database, tokenHash: string) {
  db.delete(sessions).where(eq(sessions.tokenHash, tokenHash)).run();
}

// A fast hash is enough because the token is random.
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}
