# Inventory API

Inventory management API for a small shop, built with TypeScript, Express, Drizzle and SQLite.

This is the project skeleton. It has no business logic yet, only `GET /health`.

## Requirements

Node.js 26 or later. Node runs the TypeScript files directly, so there is no build step.

## Getting started

```sh
npm install
npm start
```

Then open <http://localhost:3000/health>. It responds with status 200 and `{"status":"ok"}`.

`GET /health` shows only that the server is responding. It does not check the database.

## Configuration

To change a setting, copy `.env.example` to `.env` and edit it.

| Variable        | Default               | Meaning                                                 |
| --------------- | --------------------- | ------------------------------------------------------- |
| `PORT`          | `3000`                | Port the server listens on                              |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite database file. The server creates it if missing. |

The server exits with code 1 if a setting is invalid, the database cannot be opened, a migration fails or the port is taken.

## Commands

| Command                | What it does                                      |
| ---------------------- | ------------------------------------------------- |
| `npm run dev`          | Start the server and restart it when files change |
| `npm start`            | Start the server                                  |
| `npm test`             | Run the tests                                     |
| `npm run typecheck`    | Check types                                       |
| `npm run lint`         | Run ESLint                                        |
| `npm run format`       | Format the files with Prettier                    |
| `npm run format:check` | Check formatting without changing files           |
| `npm run db:generate`  | Generate a migration from `src/db/schema.ts`      |

## Database

The server applies pending migrations from `drizzle/` when it starts. See [ADR 0001](docs/adr/0001-run-migrations-on-startup.md).

The database uses WAL mode, so SQLite keeps `-wal` and `-shm` files next to it. To back up the database, stop the server first, then copy the database file together with any `-wal` file.
