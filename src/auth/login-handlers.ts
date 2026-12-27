import type { Request, Response } from "express";
import type { Database } from "../db/database.ts";
import type { Credentials } from "../employees/employees.ts";
import { jsonBodyHandlers, sendInvalidBody } from "../json-body.ts";
import { createLoginLimiter } from "./login-limiter.ts";
import { login } from "./login.ts";

/** Creates the handlers of `POST /auth/login`, in the order they run. */
export function createLoginHandlers(db: Database) {
  const limiter = createLoginLimiter();

  return [
    ...jsonBodyHandlers,
    async (req: Request, res: Response) => {
      const credentials = parseCredentials(req.body);
      if (credentials === undefined) {
        sendInvalidBody(res);
        return;
      }

      const attempt = limiter.startAttempt(credentials.username, req.ip);
      if ("retryAfterSeconds" in attempt) {
        res
          .status(429)
          .set("Retry-After", String(attempt.retryAfterSeconds))
          .json({ error: "Too many login attempts" });
        return;
      }

      let session;
      try {
        session = await login(db, credentials);
      } catch (error) {
        attempt.cancel();
        throw error;
      }
      if (session === undefined) {
        res.status(401).json({ error: "Invalid username or password" });
        return;
      }
      attempt.succeed();
      res.json({
        token: session.token,
        expiresAt: session.expiresAt.toISOString(),
      });
    },
  ];
}

function parseCredentials(body: unknown): Credentials | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const { username, password } = body as Record<string, unknown>;
  if (typeof username !== "string" || typeof password !== "string") {
    return undefined;
  }
  return { username, password };
}
