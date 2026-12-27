import express from "express";
import { createAuthRouter } from "./auth/router.ts";
import type { Database } from "./db/database.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { healthRouter } from "./health/router.ts";

export interface AppDependencies {
  db: Database;
}

export function createApp({ db }: AppDependencies) {
  const app = express();

  app.use("/health", healthRouter);
  app.use("/auth", createAuthRouter(db));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
