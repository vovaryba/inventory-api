import type { Request, RequestHandler } from "express";
import type { Database } from "../db/database.ts";
import { findSession } from "./sessions.ts";

export type Authentication = NonNullable<ReturnType<typeof findSession>>;

const authentications = new WeakMap<Request, Authentication>();

/** Creates the guard that lets a request through only with a valid token. */
export function createAuthenticationGuard(db: Database): RequestHandler {
  return (req, res, next) => {
    const token = parseBearerToken(req.headers.authorization);
    const authentication =
      token === undefined ? undefined : findSession(db, token);
    if (authentication === undefined) {
      res
        .status(401)
        .set("WWW-Authenticate", "Bearer")
        .json({ error: "Unauthorized" });
      return;
    }
    authentications.set(req, authentication);
    next();
  };
}

/**
 * Returns the employee who sent the request and their current session. Throws if
 * the request did not pass the guard.
 */
export function getAuthentication(req: Request): Authentication {
  const authentication = authentications.get(req);
  if (authentication === undefined) {
    throw new Error("The request did not pass the authentication guard");
  }
  return authentication;
}

function parseBearerToken(header: string | undefined): string | undefined {
  // The scheme name ignores case (RFC 9110).
  return /^Bearer +(\S+)$/i.exec(header ?? "")?.[1];
}
