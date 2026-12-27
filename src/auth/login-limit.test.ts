import request from "supertest";
import { expect, onTestFinished, test, vi } from "vitest";
import { createApp } from "../app.ts";
import { openDatabase } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";
import { verifyPassword } from "../employees/passwords.ts";

// Keeps the real functions, but lets a test make a login fail with an error.
vi.mock("../employees/passwords.ts", { spy: true });

const username = "anna";
const password = "correct horse battery";
const wrongPassword = "wrong horse battery";
const start = new Date("2026-03-01T09:00:00Z");

async function createTestApp(trustProxy?: number) {
  vi.useFakeTimers({ toFake: ["Date"], now: start });
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    vi.useRealTimers();
    db.$client.close();
  });
  await createEmployee(db, { username, password });
  return createApp({ db, trustProxy });
}

type App = ReturnType<typeof createApp>;

interface Attempt {
  username?: string;
  password?: string;
  forwardedFor?: string;
}

function sendLogin(app: App, attempt: Attempt = {}) {
  const login = request(app).post("/auth/login");
  if (attempt.forwardedFor !== undefined) {
    login.set("X-Forwarded-For", attempt.forwardedFor);
  }
  return login.send({
    username: attempt.username ?? username,
    password: attempt.password ?? password,
  });
}

async function failLogins(app: App, count: number, attempt: Attempt = {}) {
  for (let i = 0; i < count; i++) {
    const response = await sendLogin(app, {
      password: wrongPassword,
      ...attempt,
    });
    expect(response.status).toBe(401);
  }
}

/** Moves the clock to a time after the start of the test. */
function setElapsed({ minutes = 0, ms = 0 }) {
  vi.setSystemTime(start.getTime() + minutes * 60_000 + ms);
}

test("the attempt after 5 failures responds with 429, even with the correct password", async () => {
  const app = await createTestApp();
  await failLogins(app, 5);

  const response = await sendLogin(app);

  expect(response.status).toBe(429);
  expect(response.body).toEqual({ error: "Too many login attempts" });
  expect(response.headers["retry-after"]).toBe("900");
});

test("attempts are allowed again once the oldest failure is 15 minutes old", async () => {
  const app = await createTestApp();
  for (const minutes of [0, 1, 2, 3, 4]) {
    setElapsed({ minutes });
    await failLogins(app, 1);
  }

  setElapsed({ minutes: 10 });
  const early = await sendLogin(app);
  expect(early.status).toBe(429);
  expect(early.headers["retry-after"]).toBe("300");

  setElapsed({ minutes: 15, ms: -1 });
  const justBefore = await sendLogin(app);
  expect(justBefore.status).toBe(429);
  expect(justBefore.headers["retry-after"]).toBe("1");

  setElapsed({ minutes: 15 });
  await failLogins(app, 1);
  // The next oldest failure was a minute after the first.
  const next = await sendLogin(app);
  expect(next.status).toBe(429);
  expect(next.headers["retry-after"]).toBe("60");
});

test("the count ignores the case of the username", async () => {
  const app = await createTestApp();
  await failLogins(app, 3, { username: "anna" });
  await failLogins(app, 2, { username: "ANNA" });

  expect((await sendLogin(app, { username: "Anna" })).status).toBe(429);
});

test.each([
  ["an unknown username", "boris"],
  ["a username that breaks the format rules", "a b"],
])("the limit applies to %s", async (_case, unknownUsername) => {
  const app = await createTestApp();
  await failLogins(app, 5, { username: unknownUsername });

  const response = await sendLogin(app, { username: unknownUsername });

  expect(response.status).toBe(429);
});

test("a different username is not affected", async () => {
  const app = await createTestApp();
  await failLogins(app, 5, { username: "boris" });

  expect((await sendLogin(app)).status).toBe(200);
});

test("a different IP address is not affected", async () => {
  const app = await createTestApp(1);
  await failLogins(app, 5, { forwardedFor: "203.0.113.1" });

  const sameAddress = await sendLogin(app, { forwardedFor: "203.0.113.1" });
  const otherAddress = await sendLogin(app, { forwardedFor: "203.0.113.2" });

  expect(sameAddress.status).toBe(429);
  expect(otherAddress.status).toBe(200);
});

test("with a trusted proxy, an address made up by the client is ignored", async () => {
  const app = await createTestApp(1);
  for (let i = 1; i <= 5; i++) {
    // The proxy appends the real address to what the client sent.
    await failLogins(app, 1, {
      forwardedFor: `198.51.100.${i}, 203.0.113.1`,
    });
  }

  const response = await sendLogin(app, { forwardedFor: "203.0.113.1" });

  expect(response.status).toBe(429);
});

test("without a trusted proxy, forwarded headers do not change the IP address", async () => {
  const app = await createTestApp();
  for (let i = 1; i <= 5; i++) {
    await failLogins(app, 1, { forwardedFor: `203.0.113.${i}` });
  }

  const response = await sendLogin(app, { forwardedFor: "203.0.113.6" });

  expect(response.status).toBe(429);
});

test("a successful login clears the count", async () => {
  const app = await createTestApp();
  await failLogins(app, 4);
  expect((await sendLogin(app)).status).toBe(200);

  await failLogins(app, 5);

  expect((await sendLogin(app)).status).toBe(429);
});

test("invalid request bodies do not add to the count", async () => {
  const app = await createTestApp();
  await failLogins(app, 4);
  for (let i = 0; i < 5; i++) {
    const response = await request(app).post("/auth/login").send({ username });
    expect(response.status).toBe(400);
  }

  expect((await sendLogin(app)).status).toBe(200);
});

test("server errors do not add to the count", async () => {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => consoleError.mockRestore());
  const app = await createTestApp();
  for (let i = 0; i < 5; i++) {
    vi.mocked(verifyPassword).mockRejectedValueOnce(new Error("failure"));
    expect((await sendLogin(app)).status).toBe(500);
  }

  expect((await sendLogin(app)).status).toBe(200);
});

test("parallel attempts cannot get past the limit", async () => {
  const app = await createTestApp();

  const responses = await Promise.all(
    Array.from({ length: 12 }, () =>
      sendLogin(app, { password: wrongPassword }),
    ),
  );

  const statuses = responses.map((response) => response.status).sort();
  expect(statuses).toEqual([
    ...Array<number>(5).fill(401),
    ...Array<number>(7).fill(429),
  ]);
});

test("each app instance has its own count", async () => {
  const app = await createTestApp();
  const otherApp = await createTestApp();
  await failLogins(app, 5);

  expect((await sendLogin(app)).status).toBe(429);
  expect((await sendLogin(otherApp)).status).toBe(200);
});
