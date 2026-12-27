# Employee authentication

Status: ready-for-agent

## Problem Statement

The shop is about to put its stock data behind this API, but the API cannot tell an employee from a stranger. Anyone who can reach the server can call any endpoint. Every new endpoint would also be open unless its author remembered to protect it.

## Solution

Employees log in with a username and password and get a token that works for 12 hours. Everything except the health check and login requires that token, including endpoints added later. Logging out ends the session at once.

There is no registration. The shop administrator, a person with access to the server, manages employees with commands run there.

## User Stories

### Logging in

1. As an employee, I want to log in with my username and password, so that I can work with the shop's stock.
2. As an employee, I want upper and lower case in my username to be treated the same, so that a phone keyboard's automatic capital does not stop me.
3. As an employee, I want to know when my session expires, so that my client can ask me to log in again in time.
4. As an employee, I want one login to last 12 hours, so that I do not have to log in again during a shift.
5. As an employee, I want to be logged in on several devices at once, so that using a scanner does not log me out on my phone.
6. As an employee, I want to be told how long to wait after too many failed attempts, so that I know when to try again.
7. As an employee, I want a successful login to clear my earlier failed attempts, so that old typos do not count against me.
8. As an employee, I want a stranger's failed attempts from another address not to lock me out, so that nobody can stop me from working.

### Using the API

9. As an employee, I want to send my token with each request, so that the API knows who I am.
10. As an employee, I want a clear response when my token is missing, wrong or expired, so that my client can send me to login.
11. As an employee, I want an unknown address to respond with 404 when I am logged in, so that I can tell a wrong address from a login problem.
12. As an operator, I want the health check to work without a token, so that monitoring needs no credentials.

### Logging out

13. As an employee, I want logging out to end my session at once, so that nobody can use my token afterwards.
14. As an employee, I want logging out on one device to leave my other devices logged in, so that I can put one away and keep working.

### Managing employees

15. As the administrator, I want to create an employee with a command, so that only people I choose have access.
16. As the administrator, I want to type the password without it showing on screen or landing in the shell history, so that it does not leak.
17. As the administrator, I want to be told why a username or password is not accepted, so that I can correct it.
18. As the administrator, I want to be told when a username is taken, so that I do not overwrite another employee.
19. As the administrator, I want to set a new password for an employee, so that they can get back in after forgetting it.
20. As the administrator, I want a new password to end all of that employee's sessions, so that a stolen token stops working.
21. As the administrator, I want to deactivate an employee who leaves, so that they lose access at once on every device.
22. As the administrator, I want a deactivated employee's record to remain, so that future stock history can still refer to them.
23. As the administrator, I want to activate a deactivated employee again, so that someone who returns can log in with their existing password.
24. As the administrator, I want to run these commands while the server is running, so that the shop does not have to stop.

### Security and development

25. As the shop owner, I want login to give the same answer for a wrong password, an unknown username and a deactivated employee, so that strangers cannot find out who works here.
26. As the shop owner, I want password guessing to be limited, so that an attacker cannot try many passwords.
27. As the shop owner, I want a leaked database file not to reveal usable passwords or tokens, so that a lost backup does not give access.
28. As the shop owner, I want strangers to be unable to see which addresses exist, so that the API gives nothing away.
29. As a developer, I want new endpoints to require authentication by default, so that I cannot expose one by forgetting a step.
30. As a developer, I want request handlers to know which employee is calling, so that later features can record who did what.
31. As an operator, I want the documentation to say that the server needs HTTPS in front of it, so that I do not send passwords over the network in plain text.

## Implementation Decisions

### Access rule

- One authentication guard sits in the app in front of all routes except `GET /health` and `POST /auth/login`. These two are the only public endpoints. Routers do not opt in to authentication.
- The guard runs before the 404 handler, so an unknown address responds with 401 without a valid session and with 404 with one. This deliberately changes current behavior.
- The guard also runs before any request body is parsed. Login parses its own body.
- The guard makes the authenticated employee and the current session available to later handlers in a typed way.
- All employees have the same rights.

### API contract

| Request             | Case                                            | Response                                                                                         |
| ------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `POST /auth/login`  | Correct `username` and `password`               | 200 `{ "token", "expiresAt" }`                                                                   |
| `POST /auth/login`  | Wrong password, unknown or deactivated employee | 401 `{ "error": "Invalid username or password" }`                                                |
| `POST /auth/login`  | Malformed JSON, or a field missing or not text  | 400 `{ "error": "Invalid request body" }`                                                        |
| `POST /auth/login`  | Too many failed attempts                        | 429 `{ "error": "Too many login attempts" }` with `Retry-After` in seconds                       |
| `POST /auth/logout` | Valid session                                   | 204, no body                                                                                     |
| Any other request   | Missing, malformed, unknown or expired token    | 401 `{ "error": "Unauthorized" }` with `WWW-Authenticate: Bearer`; this includes `/auth/logout` |

- `expiresAt` is an ISO 8601 time in UTC.
- A username or password that breaks the format rules but is text gets the same 401 as any other wrong credentials.
- The current error handler turns every error into 500. Malformed JSON at login must produce the 400 above instead.

### Sessions

- Follow ADR 0002: opaque tokens, with sessions in SQLite.
- A token is 32 bytes from a cryptographically secure random source, encoded as base64url. The database stores only its SHA-256 hash. A fast hash is enough because the token is random.
- The client sends it as `Authorization: Bearer <token>`.
- A session expires a fixed 12 hours after login. Requests do not extend it. The duration is a constant, not a setting.
- An employee may have any number of sessions.
- Logging out deletes the current session only.
- Each successful login also deletes expired sessions. There is no background job.
- Password hashing is asynchronous, so an employee's password or status can change while a login is in progress. Before creating the session, check again, in the same transaction, that the employee is still active and the password hash is the one that was verified.

### Employees and passwords

- A username has 3 to 32 characters: Latin letters, digits, `.`, `_` and `-`. It is stored in lower case, is unique and cannot be changed.
- A password has 12 to 128 characters, with no rules about which characters.
- Passwords are hashed with argon2id from Node's built-in crypto module: 19456 KiB of memory, 2 passes, parallelism 1, a 16-byte random salt per password and a 32-byte result. The parameters are stored with the hash, so that they can be raised later without breaking existing passwords. Use the asynchronous version so that hashing does not block other requests.
- Login does the same hashing work for an unknown or deactivated employee, so that response time does not reveal who exists. Hashes are compared in constant time.

### Limiting password guessing

- After 5 failed logins within 15 minutes for the same username and IP address, further attempts for that pair get 429 until the oldest of those failures is 15 minutes old. This applies even if the password is correct.
- Failures are counted under the lower-case username, for unknown usernames too. A 400 or 429 response does not count as a failure.
- Parallel attempts must not get past the limit: count an attempt before the hashing starts, not after it finishes.
- A successful login clears the count for that pair.
- Counts live in memory, belong to one app instance and are lost on restart. Expired entries must be removed so that memory does not grow without bound.

### Employee commands

- `npm run employee:create`, `employee:set-password`, `employee:deactivate` and `employee:activate` each take the username as an argument.
- Create and set-password ask for the password twice with hidden input. They never accept it as an argument and refuse to run without an interactive terminal.
- The commands use the same configuration and database opening as the server, so they also apply pending migrations.
- They print a short result. On failure, such as an invalid value, a taken username or an unknown employee, they print the reason and exit with code 1.
- The commands are thin wrappers around employee management functions that receive the database. These functions hold all the rules.
- Setting a password and deactivating an employee each delete all of that employee's sessions in the same transaction.
- Setting a password does not activate a deactivated employee. Deactivating or activating an employee who is already in that state succeeds and changes nothing.

### Schema

- **Employees**: id, unique username, password hash, creation time, and a deactivation time that is empty while the employee is active.
- **Sessions**: unique token hash, reference to the employee, and expiry time.
- This is the project's first migration. Generate it with the existing Drizzle command. The server applies it on startup, as ADR 0001 describes.

### Configuration

- A new optional `TRUST_PROXY` setting holds the number of reverse proxies in front of the server and is passed to Express's `trust proxy` setting. It must be a non-negative integer. The default, 0, means off.
- With it off, forwarded headers are ignored, so a client cannot fake its IP address. Behind a proxy with it off, all clients share the proxy's address and therefore share the count for a username.

### Documentation

- Update the README: logging in and out, managing employees, `TRUST_PROXY`, and a clear warning that the server speaks plain HTTP and needs a reverse proxy with HTTPS. Add `TRUST_PROXY` to the example environment file.

### Dependencies

- No new packages.

## Testing Decisions

A good test checks what a caller can observe: the status, headers and body of a response, or the result of a management function. It does not check table contents, internal calls or the hashing format. The one exception is that the raw token and password must not appear in the database.

There are three seams, agreed with the user:

1. **HTTP, through the app factory** with an in-memory database. Almost all behavior is tested here. Prior art: the existing app tests with Supertest.
   - Public endpoints work without a token. An unknown address gives 401 without a session and 404 with one. The existing 404 test changes to match.
   - Every row of the API contract, including identical responses for all three causes of failed credentials.
   - Expiry just before and at 12 hours, and the end of the 15-minute limit, by controlling the clock instead of waiting.
   - Logout ends one session and leaves another working.
   - The limit applies per username and IP address, holds for parallel attempts and resets after a successful login. Different addresses are simulated with forwarded headers and a trusted proxy.
   - Setting a password or deactivating an employee ends existing sessions.
2. **Configuration loading**, for `TRUST_PROXY` only. Prior art: the existing configuration tests.
3. **Employee management functions**, which receive the database. This seam is new. Tests cover validation, taken usernames, unknown employees and repeated deactivation. HTTP tests also use these functions to create employees.

The command wrappers have no automated tests. Check hidden input, output and exit codes by hand.

Response timing is not tested automatically, because such a test would be unreliable.

## Out of Scope

- Registration through the API.
- Roles and permissions.
- Employees changing their own password. The administrator therefore knows the passwords they set.
- An endpoint that returns the current employee, and one that ends all sessions.
- Browser clients: cookies, CSRF protection and CORS.
- Refresh tokens and sessions that extend with use.
- Password reset by email, PIN login, single sign-on and two-factor authentication.
- HTTPS in the server itself.
- Listing, renaming or deleting employees.
- An audit log of logins.

## Further Notes

- Use the glossary terms **Employee** and **Deactivated employee** in code, tests and messages.
- Never log passwords, tokens or the `Authorization` header.
- The limit does not stop an attacker who uses many IP addresses. The 12-character minimum password length is the main protection there.
