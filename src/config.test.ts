import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

test("uses defaults when no variables are set", () => {
  expect(loadConfig({})).toEqual({
    port: 3000,
    databasePath: "./data/inventory.db",
    trustProxy: 0,
  });
});

test("reads the settings from the environment", () => {
  expect(
    loadConfig({
      PORT: "8080",
      DATABASE_PATH: "/tmp/shop.db",
      TRUST_PROXY: "2",
    }),
  ).toEqual({
    port: 8080,
    databasePath: "/tmp/shop.db",
    trustProxy: 2,
  });
});

test.each(["", "abc", "0", "-1", "80.5", "65536"])(
  "rejects PORT=%j",
  (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow("PORT");
  },
);

test("rejects an empty DATABASE_PATH", () => {
  expect(() => loadConfig({ DATABASE_PATH: "" })).toThrow("DATABASE_PATH");
});

test("accepts TRUST_PROXY=0", () => {
  expect(loadConfig({ TRUST_PROXY: "0" }).trustProxy).toBe(0);
});

test.each(["", " ", "abc", "true", "-1", "1.5", "1e1", "9".repeat(400)])(
  "rejects TRUST_PROXY=%j",
  (trustProxy) => {
    expect(() => loadConfig({ TRUST_PROXY: trustProxy })).toThrow(
      "TRUST_PROXY",
    );
  },
);
