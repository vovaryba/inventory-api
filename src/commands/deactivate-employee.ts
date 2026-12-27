import { deactivateEmployee } from "../employees/employees.ts";
import { runEmployeeCommand } from "./run-employee-command.ts";

await runEmployeeCommand("employee:deactivate", (username, open) => {
  const employee = deactivateEmployee(open(), username);
  return `Deactivated employee "${employee.username}"`;
});
