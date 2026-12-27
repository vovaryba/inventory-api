import type { RequestHandler } from "express";
import type { Database } from "../db/database.ts";
import { getAuthentication } from "./authentication.ts";
import { deleteSession } from "./sessions.ts";

/** Creates the handler of `POST /auth/logout`, which ends only the current session. */
export function createLogoutHandler(db: Database): RequestHandler {
  return (req, res) => {
    const { session } = getAuthentication(req);
    deleteSession(db, session.tokenHash);
    res.status(204).end();
  };
}
