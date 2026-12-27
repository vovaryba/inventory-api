# Store sessions in SQLite

Employees authenticate with an opaque random bearer token that identifies a session stored in SQLite. The database keeps only a hash of the token. A session lasts a fixed 12 hours. Logging out, resetting a password or deactivating an employee must end access at once, and with a single server and a local database, looking up the session on each request is cheap.

## Considered Options

- **JWT**: needs no lookup, but a token stays valid until it expires. Ending access earlier needs a server-side revocation list, which brings the lookup back.
- **Session cookie**: suits a browser client, but the API has none, and cookies would require CSRF protection.

## Consequences

- Every authenticated request reads the database.
- Clients store the token themselves and send it in the `Authorization` header. Adding a browser client would require revisiting how the token is stored and sent.
