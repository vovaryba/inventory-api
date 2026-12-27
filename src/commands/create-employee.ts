import { loadConfig } from "../config.ts";
import { openDatabase } from "../db/database.ts";
import { createEmployee } from "../employees/employees.ts";
import { readNewPassword } from "./read-new-password.ts";

try {
  const [username, ...rest] = process.argv.slice(2);
  if (username === undefined || rest.length > 0) {
    throw new Error("Usage: npm run employee:create <username>");
  }
  const config = loadConfig(process.env);
  const password = await readNewPassword();

  const db = openDatabase(config.databasePath);
  try {
    const employee = await createEmployee(db, { username, password });
    console.log(`Created employee "${employee.username}"`);
  } finally {
    db.$client.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
