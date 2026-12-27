import { activateEmployee } from "../employees/employees.ts";
import { runEmployeeCommand } from "./run-employee-command.ts";

await runEmployeeCommand("employee:activate", (username, open) => {
  const employee = activateEmployee(open(), username);
  return `Activated employee "${employee.username}"`;
});
