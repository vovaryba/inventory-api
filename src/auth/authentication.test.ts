import express from "express";
import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";
import {
  createAuthenticationGuard,
  getAuthentication,
} from "./authentication.ts";

const username = "anna";
const password = "correct horse battery";

async function createTestApp() {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  await createEmployee(db, { username, password });
  return { app: createApp({ db }), db };
}

type App = ReturnType<typeof createApp>;

async function logIn(app: App): Promise<string> {
  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });
  expect(response.status).toBe(200);
  return response.body.token;
}

/** Requests an unknown address, which gives 404 once the guard lets it through. */
function requestWith(app: App, authorization: string) {
  return request(app).get("/unknown").set("Authorization", authorization);
}

function expectUnauthorized(response: request.Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Unauthorized" });
  expect(response.headers["www-authenticate"]).toBe("Bearer");
}

test.each([
  ["GET", "/unknown"],
  ["GET", "/"],
  // Only GET /health and POST /auth/login are public, not their whole paths.
  ["POST", "/health"],
  ["OPTIONS", "/health"],
  ["GET", "/health/unknown"],
  ["GET", "/auth/login"],
  ["OPTIONS", "/auth/login"],
  ["POST", "/auth/unknown"],
])("%s %s without a token responds with 401", async (method, path) => {
  const { app } = await createTestApp();

  const response =
    await request(app)[method.toLowerCase() as "get" | "post" | "options"](
      path,
    );

  expectUnauthorized(response);
});

test("the scheme name may be in any case", async () => {
  const { app } = await createTestApp();
  const token = await logIn(app);

  const response = await requestWith(app, `bearer ${token}`);

  expect(response.status).toBe(404);
});

test.each([
  ["no scheme", (token: string) => token],
  ["another scheme", (token: string) => `Basic ${token}`],
  ["no token", () => "Bearer"],
  ["extra text after the token", (token: string) => `Bearer ${token} extra`],
  ["an unknown token", () => `Bearer ${"a".repeat(43)}`],
  [
    "a token in another case",
    (token: string) => `Bearer ${token.toUpperCase()}`,
  ],
])("a header with %s responds with 401", async (_case, authorization) => {
  const { app } = await createTestApp();
  const token = await logIn(app);

  expectUnauthorized(await requestWith(app, authorization(token)));
});

test("a token works until 12 hours after login, however often it is used", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-01T20:30:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { app } = await createTestApp();
  const authorization = `Bearer ${await logIn(app)}`;

  vi.setSystemTime(new Date("2026-03-02T02:30:00Z"));
  expect((await requestWith(app, authorization)).status).toBe(404);

  vi.setSystemTime(new Date("2026-03-02T08:29:59.999Z"));
  expect((await requestWith(app, authorization)).status).toBe(404);

  vi.setSystemTime(new Date("2026-03-02T08:30:00Z"));
  expectUnauthorized(await requestWith(app, authorization));
});

test("a token is checked before the body is parsed", async () => {
  const { app } = await createTestApp();

  const response = await request(app)
    .post("/unknown")
    .type("json")
    .send("{malformed");

  expectUnauthorized(response);
});

test("a handler behind the guard can read the employee and the session", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-01T20:30:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { app, db } = await createTestApp();
  await createEmployee(db, { username: "boris", password });
  const token = await logIn(app);
  // No endpoint of the app uses them yet, so put one behind the same guard.
  const guarded = express();
  guarded.use(createAuthenticationGuard(db));
  guarded.get("/", (req, res) => {
    const { employee, session } = getAuthentication(req);
    res.json({ username: employee.username, expiresAt: session.expiresAt });
  });

  const response = await request(guarded)
    .get("/")
    .set("Authorization", `Bearer ${token}`);

  expect(response.body).toEqual({
    username,
    expiresAt: "2026-03-02T08:30:00.000Z",
  });
});
