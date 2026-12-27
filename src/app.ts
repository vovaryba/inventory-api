import express from "express";
import { createAuthenticationGuard } from "./auth/authentication.ts";
import { createLoginHandlers } from "./auth/login-handlers.ts";
import { createLogoutHandler } from "./auth/logout-handler.ts";
import type { Database } from "./db/database.ts";
import { errorHandler, notFoundHandler } from "./errors.ts";
import { healthHandler } from "./health/handler.ts";
import { createMovementHandlers } from "./movements/movement-handlers.ts";
import { createProductHandlers } from "./products/product-handlers.ts";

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

  const productHandlers = createProductHandlers(db);
  app.post("/products", productHandlers.create);
  app.get("/products", productHandlers.list);
  app.get("/products/:id", productHandlers.view);
  app.patch("/products/:id", productHandlers.change);
  app.post("/products/:id/archive", productHandlers.archive);
  app.post("/products/:id/unarchive", productHandlers.unarchive);

  const movementHandlers = createMovementHandlers(db);
  app.post("/products/:id/receipts", movementHandlers.recordReceipt);
  app.post("/products/:id/issues", movementHandlers.recordIssue);
  app.get("/products/:id/movements", movementHandlers.list);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
