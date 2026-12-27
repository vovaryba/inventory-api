# 04: Reset passwords and deactivate employees

**What to build:** The administrator can set a new password for an employee, deactivate an employee who leaves, and activate them again if they return. Setting a password or deactivating an employee ends all of that employee's sessions at once.

See the [spec](../spec.md) for the full rules.

**Blocked by:** 02 (Require authentication by default)

**Status:** ready-for-agent

- [ ] `npm run employee:set-password`, `employee:deactivate` and `employee:activate` each take the username as an argument and print a short result. On failure they print the reason and exit with code 1.
- [ ] `employee:set-password` reads the password the same way as `employee:create` and applies the same rules.
- [ ] After a new password is set, the old password and all existing tokens stop working, and the new password works.
- [ ] After deactivation, all existing tokens stop working. Login returns the same 401 as a wrong password and does the same hashing work.
- [ ] After activation, the employee can log in with their existing password. Tokens from before the deactivation still do not work.
- [ ] Setting a password does not activate a deactivated employee.
- [ ] Deactivating or activating an employee who is already in that state succeeds and changes nothing.
- [ ] A deactivated employee's record remains. A generated migration adds the deactivation time and keeps existing employees active.
- [ ] Ending the sessions happens in the same transaction as the password change or deactivation.
- [ ] A login that is in progress when the employee is deactivated or their password changes does not create a session. The check and the session creation share one transaction.
- [ ] The commands are thin wrappers around employee management functions that receive the database.
- [ ] The README covers the three commands.
- [ ] Tests cover the management functions, and their effect on login and tokens over HTTP.
- [ ] Hidden input, output and exit codes of the commands are checked by hand, or the report says that they were not.
