# 01: Create an employee and log in

**What to build:** The administrator creates an employee with a command on the server. That employee logs in through the API with their username and password and gets a token and its expiry time. No endpoint requires the token yet; ticket 02 adds that.

See the [spec](../spec.md) for the full rules and API contract, and ADR 0002 for sessions.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `npm run employee:create` takes the username as an argument and asks for the password twice with hidden input. It refuses to run without an interactive terminal.
- [ ] The command reports success, or prints the reason and exits with code 1, for an invalid username or password, passwords that do not match, or a taken username.
- [ ] Usernames and passwords follow the format rules in the spec. Usernames are stored in lower case, and login ignores their case.
- [ ] The command is a thin wrapper around an employee management function that receives the database.
- [ ] Correct credentials at `POST /auth/login` return 200 with `token` and `expiresAt`, 12 hours after login, as an ISO 8601 UTC time.
- [ ] A wrong password and an unknown username return the same 401, and both do the same hashing work. Text that breaks the format rules also gets this 401.
- [ ] Malformed JSON, or a field that is missing or not text, returns 400 with the error from the spec, not 500.
- [ ] An employee can log in several times, and each login creates a separate session.
- [ ] Each successful login also deletes expired sessions.
- [ ] Passwords are hashed asynchronously with argon2id, using the parameters in the spec. Raw passwords and tokens are never stored or logged.
- [ ] The employees and sessions tables come from the project's first generated migration. The employees table has no deactivation time yet; ticket 04 adds it.
- [ ] The README covers creating an employee and logging in, and warns that the server needs a reverse proxy with HTTPS.
- [ ] Tests cover login over HTTP and the employee management function. No new packages are added.
- [ ] Hidden input, output and exit codes of the command are checked by hand, or the report says that they were not.
