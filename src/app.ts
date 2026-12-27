import express from "express";
import { createAuthenticationGuard } from "./auth/authentication.ts";
import { createLoginHandlers } from "./auth/login-handlers.ts";
import { createLogoutHandler } from "./auth/logout-handler.ts";
import type { Database } from "./db/database.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { healthHandler } from "./health/handler.ts";

export interface AppDependencies {
  db: Database;
  /** Number of reverse proxies in front of the server. Defaults to 0. */
  trustProxy?: number;
}

export function createApp({ db, trustProxy = 0 }: AppDependencies) {
  const app = express();
  app.set("trust proxy", trustProxy);

  // The only public endpoints. They are not in routers, because a router would
  // also answer OPTIONS requests and expose any endpoint added to it later.
  app.get("/health", healthHandler);
  app.post("/auth/login", createLoginHandlers(db));

  // Everything below requires a valid token. Add new endpoints and body parsers here.
  app.use(createAuthenticationGuard(db));

  app.post("/auth/logout", createLogoutHandler(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
