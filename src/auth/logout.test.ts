import request from "supertest";
import { expect, onTestFinished, test } from "vitest";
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
  return createApp({ db });
}

type App = Awaited<ReturnType<typeof createTestApp>>;

async function logIn(app: App): Promise<string> {
  const response = await request(app)
    .post("/auth/login")
    .send({ username, password });
  expect(response.status).toBe(200);
  return response.body.token;
}

function logOut(app: App, token: string) {
  return request(app)
    .post("/auth/logout")
    .set("Authorization", `Bearer ${token}`);
}

/** Requests an unknown address, which gives 404 with a valid token. */
function requestWith(app: App, token: string) {
  return request(app).get("/unknown").set("Authorization", `Bearer ${token}`);
}

function expectUnauthorized(response: request.Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({ error: "Unauthorized" });
  expect(response.headers["www-authenticate"]).toBe("Bearer");
}

test("logging out responds with 204 and no body", async () => {
  const app = await createTestApp();
  const token = await logIn(app);

  const response = await logOut(app, token);

  expect(response.status).toBe(204);
  expect(response.text).toBe("");
});

test("a token stops working after logging out, also for a second logout", async () => {
  const app = await createTestApp();
  const token = await logIn(app);
  expect((await requestWith(app, token)).status).toBe(404);

  await logOut(app, token);

  expectUnauthorized(await requestWith(app, token));
  expectUnauthorized(await logOut(app, token));
});

test("logging out leaves the employee's other sessions working", async () => {
  const app = await createTestApp();
  const phoneToken = await logIn(app);
  const scannerToken = await logIn(app);

  await logOut(app, phoneToken);

  expectUnauthorized(await requestWith(app, phoneToken));
  expect((await requestWith(app, scannerToken)).status).toBe(404);
});

test("logging out without a token responds with 401", async () => {
  const app = await createTestApp();

  expectUnauthorized(await request(app).post("/auth/logout"));
});

test("logging out with an unknown token responds with 401", async () => {
  const app = await createTestApp();

  expectUnauthorized(await logOut(app, "a".repeat(43)));
});
