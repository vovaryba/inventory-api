# Run migrations on startup

The server applies pending database migrations every time it starts, before it opens the port, and exits if one fails. The shop runs a single server with one SQLite file, so there is no second instance to race with, and nobody can forget a separate migration step.

## Considered Options

- **A separate migration command**: gives control over when the schema changes, but the server can then run against an outdated schema if someone skips it.

## Consequences

- A faulty migration reaches the live database on the next start. Back up the database before each update.
- Running more than one server instance against the same database would require revisiting this decision.
