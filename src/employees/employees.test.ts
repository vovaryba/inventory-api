import { expect, onTestFinished, test, vi } from "vitest";
import { openDatabase } from "../db/database.ts";
import {
  activateEmployee,
  createEmployee,
  deactivateEmployee,
  setPassword,
} from "./employees.ts";

const password = "correct horse battery";

function openTestDatabase() {
  const db = openDatabase(":memory:");
  onTestFinished(() => {
    db.$client.close();
  });
  return db;
}

test("creates an employee with a lower-case username", async () => {
  const db = openTestDatabase();

  const employee = await createEmployee(db, { username: "Anna.K", password });

  expect(employee.username).toBe("anna.k");
});

test.each(["abc", "a".repeat(32), "0.a_b-c"])(
  "accepts the username %j",
  async (username) => {
    const db = openTestDatabase();

    const employee = await createEmployee(db, { username, password });

    expect(employee.username).toBe(username);
  },
);

test.each([
  "",
  "ab",
  "a".repeat(33),
  "anna k",
  " anna",
  "anna\n",
  "анна",
  "anna@shop",
  // The Kelvin sign, which turns into a Latin "k" in lower case.
  "\u212Aate",
])("rejects the username %j", async (username) => {
  const db = openTestDatabase();

  await expect(createEmployee(db, { username, password })).rejects.toThrow(
    "Username must have 3 to 32 characters",
  );
});

test.each([
  "a".repeat(12),
  "a".repeat(128),
  " ".repeat(12),
  "пароль из слов",
  "🔑".repeat(128),
])("accepts the password %j", async (password) => {
  const db = openTestDatabase();

  const employee = await createEmployee(db, { username: "anna", password });

  expect(employee.username).toBe("anna");
});

test.each(["", "a".repeat(11), "a".repeat(129), "🔑".repeat(11)])(
  "rejects the password %j",
  async (password) => {
    const db = openTestDatabase();

    await expect(
      createEmployee(db, { username: "anna", password }),
    ).rejects.toThrow("Password must have 12 to 128 characters");
  },
);

test("rejects a taken username in any case", async () => {
  const db = openTestDatabase();
  await createEmployee(db, { username: "anna", password });

  await expect(
    createEmployee(db, { username: "ANNA", password: "another password" }),
  ).rejects.toThrow('Username "anna" is already taken');
});

test("sets a password for a username in any case", async () => {
  const db = openTestDatabase();
  await createEmployee(db, { username: "anna", password });

  const employee = await setPassword(db, {
    username: "ANNA",
    password: "another password",
  });

  expect(employee.username).toBe("anna");
});

test.each(["a".repeat(11), "a".repeat(129)])(
  "does not set the password %j",
  async (newPassword) => {
    const db = openTestDatabase();
    await createEmployee(db, { username: "anna", password });

    await expect(
      setPassword(db, { username: "anna", password: newPassword }),
    ).rejects.toThrow("Password must have 12 to 128 characters");
  },
);

test.each(["boris", "a b"])(
  "does not set a password for the unknown employee %j",
  async (username) => {
    const db = openTestDatabase();
    await createEmployee(db, { username: "anna", password });

    await expect(setPassword(db, { username, password })).rejects.toThrow(
      `Employee "${username}" does not exist`,
    );
  },
);

test("deactivates and activates an employee by username in any case", async () => {
  const db = openTestDatabase();
  await createEmployee(db, { username: "anna", password });

  expect(deactivateEmployee(db, "ANNA").username).toBe("anna");
  expect(activateEmployee(db, "Anna").username).toBe("anna");
});

test("repeated deactivation succeeds and keeps the first deactivation time", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-01T10:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const db = openTestDatabase();
  await createEmployee(db, { username: "anna", password });
  const first = deactivateEmployee(db, "anna");

  vi.setSystemTime(new Date("2026-03-02T10:00:00Z"));
  const second = deactivateEmployee(db, "anna");

  expect(first.deactivatedAt).toEqual(new Date("2026-03-01T10:00:00Z"));
  expect(second).toEqual(first);
});

test("repeated activation succeeds", async () => {
  const db = openTestDatabase();
  await createEmployee(db, { username: "anna", password });
  deactivateEmployee(db, "anna");
  const first = activateEmployee(db, "anna");

  const second = activateEmployee(db, "anna");

  expect(first.deactivatedAt).toBeNull();
  expect(second).toEqual(first);
});

test("does not deactivate or activate an unknown employee", () => {
  const db = openTestDatabase();

  expect(() => deactivateEmployee(db, "boris")).toThrow(
    'Employee "boris" does not exist',
  );
  expect(() => activateEmployee(db, "boris")).toThrow(
    'Employee "boris" does not exist',
  );
});

test("a deactivated employee keeps their username", async () => {
  const db = openTestDatabase();
  await createEmployee(db, { username: "anna", password });
  deactivateEmployee(db, "anna");

  await expect(
    createEmployee(db, { username: "anna", password }),
  ).rejects.toThrow('Username "anna" is already taken');
});
