import { createHash } from "node:crypto";

const maxFailures = 5;
const windowMs = 15 * 60 * 1000;

/** A login attempt in progress. It counts as a failure unless one of these is called. */
export interface LoginAttempt {
  /** Clears the count, because the login succeeded. */
  succeed(): void;
  /** Stops counting this attempt, because an error left it without a result. */
  cancel(): void;
}

/**
 * Limits failed logins for each pair of username and IP address. Counts live in
 * memory, so each limiter has its own and they are lost on restart.
 */
export function createLoginLimiter() {
  // Start times of the counted attempts of each pair, oldest first. The pairs are
  // in the order in which they last started one, so the oldest come first.
  const attemptsByPair = new Map<string, number[]>();

  function removeExpired(now: number) {
    for (const [pair, attempts] of attemptsByPair) {
      const latest = attempts.at(-1);
      if (latest !== undefined && !isExpired(latest, now)) {
        return;
      }
      attemptsByPair.delete(pair);
    }
  }

  return {
    /**
     * Counts an attempt at once, before its result is known, so that parallel
     * attempts cannot get past the limit. If the limit is reached, counts
     * nothing and returns how long to wait.
     */
    startAttempt(
      username: string,
      ipAddress: string | undefined,
    ): LoginAttempt | { retryAfterSeconds: number } {
      const now = Date.now();
      removeExpired(now);

      const pair = hashPair(username, ipAddress);
      const attempts = (attemptsByPair.get(pair) ?? []).filter(
        (startedAt) => !isExpired(startedAt, now),
      );
      const [oldest] = attempts;
      if (oldest !== undefined && attempts.length >= maxFailures) {
        return {
          retryAfterSeconds: Math.ceil((oldest + windowMs - now) / 1000),
        };
      }

      attempts.push(now);
      // Delete first, because setting an existing key would keep its old position.
      attemptsByPair.delete(pair);
      attemptsByPair.set(pair, attempts);

      return {
        succeed() {
          attemptsByPair.delete(pair);
        },
        cancel() {
          const current = attemptsByPair.get(pair);
          const index = current?.indexOf(now) ?? -1;
          if (index !== -1) {
            current?.splice(index, 1);
          }
        },
      };
    },
  };
}

function isExpired(startedAt: number, now: number): boolean {
  return now - startedAt >= windowMs;
}

// A username can be as long as the request body allows. The hash keeps every key
// short, so that long usernames cannot fill the memory.
function hashPair(username: string, ipAddress: string | undefined): string {
  return createHash("sha256")
    .update(JSON.stringify([username.toLowerCase(), ipAddress]))
    .digest("base64url");
}
