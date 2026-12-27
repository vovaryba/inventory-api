export interface Config {
  port: number;
  databasePath: string;
  /** Number of reverse proxies in front of the server. */
  trustProxy: number;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  return {
    port: parsePort(env.PORT ?? "3000"),
    databasePath: parseDatabasePath(env.DATABASE_PATH ?? "./data/inventory.db"),
    trustProxy: parseTrustProxy(env.TRUST_PROXY ?? "0"),
  };
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(
      `PORT must be an integer from 1 to 65535, got ${JSON.stringify(value)}`,
    );
  }
  return port;
}

function parseDatabasePath(value: string): string {
  // SQLite treats an empty path as a temporary database and drops its data on close.
  if (value.trim() === "") {
    throw new Error("DATABASE_PATH must not be empty");
  }
  return value;
}

function parseTrustProxy(value: string): number {
  const proxies = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(proxies)) {
    throw new Error(
      `TRUST_PROXY must be a non-negative integer, got ${JSON.stringify(value)}`,
    );
  }
  return proxies;
}
