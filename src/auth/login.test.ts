import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";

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

test("correct credentials respond with a token that expires in 12 hours", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-01T20:30:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { app } = await createTestApp();

  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    // 32 bytes in base64url
    token: expect.stringMatching(/^[\w-]{43}$/),
    expiresAt: "2026-03-02T08:30:00.000Z",
  });
});

test("login ignores the case of the username", async () => {
  const { app } = await createTestApp();

  const response = await request(app)
    .post("/auth/login")
    .send({ username: "ANNA", password });

  expect(response.status).toBe(200);
});

test("each login gives a different token", async () => {
  const { app } = await createTestApp();

  const first = await request(app)
    .post("/auth/login")
    .send({ username, password });
  const second = await request(app)
    .post("/auth/login")
    .send({ username, password });

  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  expect(second.body.token).not.toBe(first.body.token);
});

test.each([
  ["a wrong password", { username, password: "wrong horse battery" }],
  [
    "a password in another case",
    { username, password: password.toUpperCase() },
  ],
  ["an unknown username", { username: "boris", password }],
  ["a username that breaks the format rules", { username: "a b", password }],
  ["a password that breaks the format rules", { username, password: "short" }],
  ["empty text", { username: "", password: "" }],
])("%s responds with 401", async (_case, credentials) => {
  const { app } = await createTestApp();

  const response = await request(app).post("/auth/login").send(credentials);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid username or password" });
});

test.each([
  ["malformed JSON", '{"username": "anna", "password": '],
  ["an empty body", ""],
  ["a list", "[]"],
  ["a missing username", JSON.stringify({ password })],
  ["a missing password", JSON.stringify({ username })],
  ["a username that is not text", JSON.stringify({ username: 1, password })],
  ["a null password", JSON.stringify({ username, password: null })],
])("%s responds with 400", async (_case, body) => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => consoleError.mockRestore());
  const { app } = await createTestApp();

  const response = await request(app)
    .post("/auth/login")
    .type("json")
    .send(body);

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid request body" });
  // The body may contain a password.
  expect(consoleError).not.toHaveBeenCalled();
});

test("a body that is not JSON responds with 400", async () => {
  const { app } = await createTestApp();

  const response = await request(app)
    .post("/auth/login")
    .type("form")
    .send({ username, password });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "Invalid request body" });
});

test("the database does not contain the raw password or token", async () => {
  const { app, db } = await createTestApp();

  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });

  const contents = db.$client.serialize();
  expect(contents.includes(username)).toBe(true);
  expect(contents.includes(password)).toBe(false);
  expect(contents.includes(response.body.token)).toBe(false);
});
