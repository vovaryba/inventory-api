import express from "express";
import type { Database } from "./db/database.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { healthRouter } from "./health/router.ts";

export interface AppDependencies {
  db: Database;
}

// Nothing uses the database yet: future feature routers receive it from here.
export function createApp(_dependencies: AppDependencies) {
  const app = express();

  app.use("/health", healthRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
