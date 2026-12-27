import { createEmployee } from "../employees/employees.ts";
import { readNewPassword } from "./read-new-password.ts";
import { runEmployeeCommand } from "./run-employee-command.ts";

await runEmployeeCommand("employee:create", async (username, open) => {
  const password = await readNewPassword();
  const employee = await createEmployee(open(), { username, password });
  return `Created employee "${employee.username}"`;
});
