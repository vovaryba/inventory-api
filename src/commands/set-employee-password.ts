import { setPassword } from "../employees/employees.ts";
import { readNewPassword } from "./read-new-password.ts";
import { runEmployeeCommand } from "./run-employee-command.ts";

await runEmployeeCommand("employee:set-password", async (username, open) => {
  const password = await readNewPassword();
  const employee = await setPassword(open(), { username, password });
  return `Set a new password for employee "${employee.username}"`;
});
