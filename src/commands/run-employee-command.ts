import { loadConfig } from "../config.ts";
import { openDatabase, type Database } from "../db/database.ts";

/**
 * Runs a command that takes a username, and prints the text that `run` returns.
 * On failure prints the reason and sets exit code 1. `run` opens the database
 * itself, so that it can ask for input first.
 */
export async function runEmployeeCommand(
  scriptName: string,
  run: (username: string, open: () => Database) => string | Promise<string>,
) {
  let db: Database | undefined;
  try {
    const [username, ...rest] = process.argv.slice(2);
    if (username === undefined || rest.length > 0) {
      throw new Error(`Usage: npm run ${scriptName} <username>`);
    }
    const config = loadConfig(process.env);
    const result = await run(
      username,
      () => (db = openDatabase(config.databasePath)),
    );
    console.log(result);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    db?.$client.close();
  }
}
