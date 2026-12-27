import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase, type Database } from "../db/database.ts";
import {
  activateEmployee,
  createEmployee,
  deactivateEmployee,
  setPassword,
} from "../employees/employees.ts";
import { verifyPassword } from "../employees/passwords.ts";

// Keeps the real functions, but lets a test act in the middle of a login.
vi.mock("../employees/passwords.ts", { spy: true });

const username = "anna";
const password = "correct horse battery";
const newPassword = "another horse battery";

async function createTestApp() {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  await createEmployee(db, { username, password });
  return { app: createApp({ db }), db };
}

type App = ReturnType<typeof createApp>;

function sendLogin(app: App, credentials = { username, password }) {
  return request(app).post("/auth/login").send(credentials);
}

async function logIn(app: App, credentials = { username, password }) {
  const response = await sendLogin(app, credentials);
  expect(response.status).toBe(200);
  return response.body.token as string;
}

/** Requests an unknown address, which gives 404 with a valid token and 401 without. */
async function getStatus(app: App, token: string) {
  const response = await request(app)
    .get("/unknown")
    .set("Authorization", `Bearer ${token}`);
  return response.status;
}

test("a new password replaces the old one", async () => {
  const { app, db } = await createTestApp();

  await setPassword(db, { username, password: newPassword });

  expect((await sendLogin(app)).status).toBe(401);
  const response = await sendLogin(app, { username, password: newPassword });
  expect(response.status).toBe(200);
});

test("a new password ends all sessions of that employee only", async () => {
  const { app, db } = await createTestApp();
  const boris = { username: "boris", password };
  await createEmployee(db, boris);
  const first = await logIn(app);
  const second = await logIn(app);
  const other = await logIn(app, boris);

  await setPassword(db, { username, password: newPassword });

  expect(await getStatus(app, first)).toBe(401);
  expect(await getStatus(app, second)).toBe(401);
  expect(await getStatus(app, other)).toBe(404);
});

test("deactivation ends all sessions of that employee only", async () => {
  const { app, db } = await createTestApp();
  const boris = { username: "boris", password };
  await createEmployee(db, boris);
  const first = await logIn(app);
  const second = await logIn(app);
  const other = await logIn(app, boris);

  deactivateEmployee(db, username);

  expect(await getStatus(app, first)).toBe(401);
  expect(await getStatus(app, second)).toBe(401);
  expect(await getStatus(app, other)).toBe(404);
});

test("a deactivated employee gets the same login response as for a wrong password", async () => {
  const { app, db } = await createTestApp();
  const wrongPassword = await sendLogin(app, {
    username,
    password: newPassword,
  });

  deactivateEmployee(db, username);
  const response = await sendLogin(app);

  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid username or password" });
  expect(response.text).toBe(wrongPassword.text);
});

test("after activation the existing password works but old tokens do not", async () => {
  const { app, db } = await createTestApp();
  const oldToken = await logIn(app);
  deactivateEmployee(db, username);

  activateEmployee(db, username);

  expect(await getStatus(app, oldToken)).toBe(401);
  expect(await getStatus(app, await logIn(app))).toBe(404);
});

test("a new password does not activate a deactivated employee", async () => {
  const { app, db } = await createTestApp();
  deactivateEmployee(db, username);

  await setPassword(db, { username, password: newPassword });

  const credentials = { username, password: newPassword };
  expect((await sendLogin(app, credentials)).status).toBe(401);
  activateEmployee(db, username);
  expect((await sendLogin(app, credentials)).status).toBe(200);
});

test("activating an active employee keeps their sessions", async () => {
  const { app, db } = await createTestApp();
  const token = await logIn(app);

  activateEmployee(db, username);

  expect(await getStatus(app, token)).toBe(404);
});

test.each<[string, (db: Database) => unknown]>([
  ["deactivation", (db) => deactivateEmployee(db, username)],
  [
    "a password change",
    (db) => setPassword(db, { username, password: newPassword }),
  ],
])("%s during a login prevents the session", async (_case, change) => {
  const { app, db } = await createTestApp();
  const { verifyPassword: realVerifyPassword } = await vi.importActual<
    typeof import("../employees/passwords.ts")
  >("../employees/passwords.ts");
  const results: boolean[] = [];
  vi.mocked(verifyPassword).mockImplementationOnce(async (...args) => {
    const verified = await realVerifyPassword(...args);
    results.push(verified);
    await change(db);
    return verified;
  });

  const response = await sendLogin(app);

  // The password was correct, so only the change can have stopped the login.
  expect(results).toEqual([true]);
  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Invalid username or password" });
});
