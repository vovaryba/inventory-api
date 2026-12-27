# Inventory API

Inventory management API for a small shop, built with TypeScript, Express, Drizzle and SQLite.

Only logged-in employees can use the API. So far it has no stock endpoints, only the health check, login and logout.

> [!WARNING]
> The server speaks plain HTTP, so passwords and tokens would cross the network unencrypted. Put a reverse proxy with HTTPS in front of it. Nothing limits password guessing yet, so do not expose the server to a network at all for now.

## Requirements

Node.js 26 or later. Node runs the TypeScript files directly, so there is no build step.

## Getting started

```sh
npm install
npm start
```

Then open <http://localhost:3000/health>. It responds with status 200 and `{"status":"ok"}`.

`GET /health` shows only that the server is responding. It does not check the database.

## Employees

There is no registration. The administrator creates each employee with a command on the server, which also works while the server is running:

```sh
npm run employee:create anna
```

The command asks for the password twice and does not show it. It needs an interactive terminal. If it fails, it prints the reason and exits with code 1.

- A username has 3 to 32 characters: Latin letters, digits, `.`, `_` and `-`. Upper and lower case are treated the same.
- A password has 12 to 128 characters of any kind.

## Logging in

Send the username and password as JSON to `POST /auth/login`:

```json
{ "username": "anna", "password": "correct horse battery" }
```

The response has a token and the time it expires, 12 hours after login:

```json
{
  "token": "pXv0cH0bq0m3v2l1Y8yq0yWm8m0Tn3sJ5b7R2kQwZ9E",
  "expiresAt": "2026-03-02T08:30:00.000Z"
}
```

An employee can be logged in on several devices at once. Each login gives a separate token.

| Status | `error`                        | Cause                                                         |
| ------ | ------------------------------ | ------------------------------------------------------------- |
| 400    | `Invalid request body`         | The body is not valid JSON, or a field is missing or not text |
| 401    | `Invalid username or password` | The username or password is wrong                             |

## Using the API

Send the token from login in the `Authorization` header of each request:

```sh
curl -H "Authorization: Bearer <token>" http://localhost:3000/some-address
```

Only two endpoints are public and work without a token:

- `GET /health`
- `POST /auth/login`

Any other request with a missing, malformed, unknown, expired or logged-out token gets status 401, `{"error":"Unauthorized"}` and the header `WWW-Authenticate: Bearer`. This includes addresses that do not exist: they give 404 only with a valid token.

A token stops working 12 hours after login. Using it does not extend that time, so log in again to get a new one.

## Logging out

Send `POST /auth/logout` with the token and no body:

```sh
curl -X POST -H "Authorization: Bearer <token>" http://localhost:3000/auth/logout
```

It responds with status 204 and no body. The token stops working at once, so using it again, even to log out, gives 401. The employee's other devices stay logged in.

## Configuration

To change a setting, copy `.env.example` to `.env` and edit it.

| Variable        | Default               | Meaning                                                 |
| --------------- | --------------------- | ------------------------------------------------------- |
| `PORT`          | `3000`                | Port the server listens on                              |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite database file. The server creates it if missing. |

The server exits with code 1 if a setting is invalid, the database cannot be opened, a migration fails or the port is taken.

## Commands

| Command                              | What it does                                      |
| ------------------------------------ | ------------------------------------------------- |
| `npm run dev`                        | Start the server and restart it when files change |
| `npm start`                          | Start the server                                  |
| `npm run employee:create <username>` | Create an employee                                |
| `npm test`                           | Run the tests                                     |
| `npm run typecheck`                  | Check types                                       |
| `npm run lint`                       | Run ESLint                                        |
| `npm run format`                     | Format the files with Prettier                    |
| `npm run format:check`               | Check formatting without changing files           |
| `npm run db:generate`                | Generate a migration from `src/db/schema.ts`      |

## Database

The server applies pending migrations from `drizzle/` when it starts. `npm run employee:create` applies them too, so after an update, back up the database before running either. See [ADR 0001](docs/adr/0001-run-migrations-on-startup.md).

The database uses WAL mode, so SQLite keeps `-wal` and `-shm` files next to it. To back up the database, stop the server first, then copy the database file together with any `-wal` file.
