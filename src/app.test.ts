import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "./app.ts";
import { openDatabase } from "./db/database.ts";
import { createEmployee } from "./employees/employees.ts";

function createTestApp() {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  return { app: createApp({ db }), db };
}

test("GET /health responds with 200 and status ok", async () => {
  const { app } = createTestApp();

  const response = await request(app).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ status: "ok" });
});

test("an unknown address responds with 404 in JSON to a logged-in employee", async () => {
  const { app, db } = createTestApp();
  const credentials = { username: "anna", password: "correct horse battery" };
  await createEmployee(db, credentials);
  const login = await request(app).post("/auth/login").send(credentials);

  const response = await request(app)
    .get("/unknown")
    .set("Authorization", `Bearer ${login.body.token}`);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: "Not found" });
});

test("an unhandled error responds with 500 and hides the details", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => consoleError.mockRestore());
  const { app } = createTestApp();
  // No skeleton route can fail, so make the first JSON response throw.
  const failure = new Error("secret details");
  let failed = false;
  app.set("json replacer", (_key: string, value: unknown) => {
    if (!failed) {
      failed = true;
      throw failure;
    }
    return value;
  });

  const response = await request(app).get("/health");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: "Internal server error" });
  expect(consoleError).toHaveBeenCalledWith(failure);
});
