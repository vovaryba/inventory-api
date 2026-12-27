# Inventory API

Inventory management API for a small shop, built with TypeScript, Express, Drizzle and SQLite.

Only logged-in employees can use the API. They keep a list of [products](#products) in it and record [receipts and issues](#receipts-and-issues), which change the stock. Each product has a [history](#movement-history) of these movements.

> [!WARNING]
> The server speaks plain HTTP, so passwords and tokens would cross the network unencrypted. Put a reverse proxy with HTTPS in front of it, and set [`TRUST_PROXY`](#reverse-proxy) to match.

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

There is no registration. The administrator manages employees with commands on the server, which also work while the server is running. Each command takes the username. If it fails, it prints the reason and exits with code 1.

To create an employee:

```sh
npm run employee:create anna
```

The command asks for the password twice and does not show it. It needs an interactive terminal.

- A username has 3 to 32 characters: Latin letters, digits, `.`, `_` and `-`. Upper and lower case are treated the same.
- A password has 12 to 128 characters of any kind.

To set a new password, for example when an employee forgets theirs:

```sh
npm run employee:set-password anna
```

It asks for the password in the same way. The old password and all of the employee's tokens stop working at once. A deactivated employee stays deactivated.

To deactivate an employee who leaves:

```sh
npm run employee:deactivate anna
```

All of their tokens stop working at once and they can no longer log in. Their record remains, so the username stays taken.

To activate them again if they return:

```sh
npm run employee:activate anna
```

They can log in with their existing password. Their old tokens still do not work.

Deactivating or activating an employee who is already in that state succeeds and changes nothing.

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

| Status | `error`                        | Cause                                                             |
| ------ | ------------------------------ | ----------------------------------------------------------------- |
| 400    | `Invalid request body`         | The body is not valid JSON, or a field is missing or not text     |
| 401    | `Invalid username or password` | The username or password is wrong, or the employee is deactivated |
| 429    | `Too many login attempts`      | Too many failed logins, see below                                 |

After 5 failed logins within 15 minutes for the same username and IP address, further attempts for that username from that address get 429, even with the correct password. The `Retry-After` header says how many seconds to wait. That is when the oldest of those failures becomes 15 minutes old. Other addresses are not affected, and a successful login clears the count.

The server keeps the counts in memory, so a restart clears them.

## Using the API

Send the token from login in the `Authorization` header of each request:

```sh
curl -H "Authorization: Bearer <token>" http://localhost:3000/products
```

Only two endpoints are public and work without a token:

- `GET /health`
- `POST /auth/login`

Any other request with a missing, malformed, unknown or expired token, or one whose session has ended, gets status 401, `{"error":"Unauthorized"}` and the header `WWW-Authenticate: Bearer`. This includes addresses that do not exist: they give 404 only with a valid token.

A token stops working 12 hours after login. Using it does not extend that time, so log in again to get a new one. It stops working earlier if the employee logs out, gets a new password or is deactivated.

## Logging out

Send `POST /auth/logout` with the token and no body:

```sh
curl -X POST -H "Authorization: Bearer <token>" http://localhost:3000/auth/logout
```

It responds with status 204 and no body. The token stops working at once, so using it again, even to log out, gives 401. The employee's other devices stay logged in.

## Products

A product is a kind of goods the shop keeps in stock. All of these endpoints need a token.

| Request                        | Success                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------- |
| `POST /products`               | 201 with the new product                                                                      |
| `GET /products`                | 200 with the products that are not [archived](#archived-products), as `{ "products": [...] }` |
| `GET /products/:id`            | 200 with the product                                                                          |
| `PATCH /products/:id`          | 200 with the changed product                                                                  |
| `POST /products/:id/archive`   | 200 with the archived product                                                                 |
| `POST /products/:id/unarchive` | 200 with the unarchived product                                                               |

To create a product, send its name, SKU and unit as JSON to `POST /products`:

```json
{ "name": "Bolt M6", "sku": "AB-1", "unit": "piece" }
```

The response has the product:

```json
{
  "id": 1,
  "name": "Bolt M6",
  "sku": "AB-1",
  "unit": "piece",
  "stock": 0,
  "archived": false
}
```

| Field  | Rule                                                                                          |
| ------ | --------------------------------------------------------------------------------------------- |
| `name` | 1 to 200 characters. Several products can have the same name.                                 |
| `sku`  | 1 to 64 characters: Latin letters, digits, spaces, `.`, `_`, `-` and `/`. Each SKU is unique. |
| `unit` | `piece`, `kilogram`, `metre` or `litre`                                                       |

- Spaces at the ends of the name and the SKU are removed. Several spaces in a row inside a SKU become one.
- SKUs that differ only in case are the same, so `ab-1` is taken if `AB-1` exists. The SKU is shown in the case in which it was typed.
- A new product always has a `stock` of 0. Other fields in the body are ignored. To enter the quantity already on the shelf, [record a receipt](#receipts-and-issues).

The list is sorted by name without regard to case, and then by SKU.

**Changing a product**: send any of `name`, `sku` and `unit` to `PATCH /products/:id`. The same rules apply as when creating a product:

```json
{ "name": "Bolt M8", "sku": "AB-2" }
```

- Fields that are left out stay as they are. If the request is refused, nothing changes.
- The name and the SKU can be changed at any time, unless the product is [archived](#archived-products). Changing only the case of the SKU works too.
- The unit can be changed only while the product has no [movements](#receipts-and-issues), so that recorded quantities keep their meaning. Once it has any, the unit is fixed, even if the stock is 0.
- The stock cannot be changed this way, only by recording a movement.

### Archived products

Archive a product that the shop no longer keeps, and unarchive it if the shop brings it back. Both requests take no body:

```sh
curl -X POST -H "Authorization: Bearer <token>" http://localhost:3000/products/1/archive
curl -X POST -H "Authorization: Bearer <token>" http://localhost:3000/products/1/unarchive
```

- Only a product with a stock of 0 can be archived.
- An archived product has `archived` set to true. `GET /products` leaves it out, but `GET /products/:id` and its [history](#movement-history) still work.
- It cannot be changed or have new receipts and issues until it is unarchived.
- Its SKU stays taken.
- Archiving an archived product, or unarchiving one that is not archived, succeeds and changes nothing.

To list only the archived products, in the same order, send `GET /products?archived=true`. `?archived=false` is the same as leaving it out.

### Product errors

| Status | `error`                                                    | Cause                                                          |
| ------ | ---------------------------------------------------------- | -------------------------------------------------------------- |
| 400    | `Invalid request body`                                     | The body is not a valid JSON object                            |
| 400    | The broken rule                                            | A field breaks its rule, or is missing when creating a product |
| 400    | `archived must be true or false`                           | `archived` in the address of the list has another value        |
| 404    | `Not found`                                                | The product does not exist, or the id is not a valid id        |
| 409    | `SKU "AB-1" is already taken`                              | Another product has this SKU                                   |
| 409    | `Unit cannot be changed because the product has movements` | The unit would change, but the product has movements           |
| 409    | `Product is archived`                                      | An archived product cannot be changed                          |
| 409    | `Product cannot be archived because it has stock`          | The stock is not 0 when archiving                              |

## Receipts and issues

A receipt adds a quantity of a product to the stock when it comes in. An issue takes a quantity out for any reason, such as a sale, damage or loss. Both are called movements. These endpoints need a token.

| Request                       | Success                                 |
| ----------------------------- | --------------------------------------- |
| `POST /products/:id/receipts` | 201 with the movement and the new stock |
| `POST /products/:id/issues`   | 201 with the movement and the new stock |

Send the quantity, and a comment if you like, as JSON:

```json
{ "quantity": 12.5, "comment": "First delivery" }
```

The response has the movement and the stock after it:

```json
{
  "movement": {
    "id": 1,
    "kind": "receipt",
    "quantity": 12.5,
    "comment": "First delivery",
    "recordedBy": "anna",
    "recordedAt": "2026-03-01T20:30:00.000Z"
  },
  "stock": 12.5
}
```

| Field      | Rule                                                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quantity` | A number, not text, greater than 0 and at most 1,000,000. Whole for the unit `piece`, with at most 3 decimal places for the other units.            |
| `comment`  | Optional text of at most 500 characters. Spaces at the ends are removed. A comment that is missing, null, empty or only spaces is returned as null. |

- A quantity that is too precise is refused, not rounded.
- `kind` is `receipt` or `issue`. `recordedBy` is the employee whose token was used, and `recordedAt` is the server's time in UTC. Other fields in the body are ignored, so neither can be set.
- An issue can take exactly all of the stock, but not more. The stock is never negative.

| Status | `error`                             | Cause                                                                       |
| ------ | ----------------------------------- | --------------------------------------------------------------------------- |
| 400    | `Invalid request body`              | The body is not a valid JSON object                                         |
| 400    | The broken rule                     | The quantity is missing, or a field breaks its rule                         |
| 404    | `Not found`                         | The product does not exist, or the id is not a valid id                     |
| 409    | `Product is archived`               | An [archived product](#archived-products) cannot have new movements         |
| 409    | `Quantity is larger than the stock` | The issue is larger than the stock, which `available` in the response gives |

For example, an issue of 20 from a stock of 12.5 gets:

```json
{ "error": "Quantity is larger than the stock", "available": 12.5 }
```

**Initial stock**: a new product has a stock of 0. Record the quantity already on the shelf as an ordinary receipt.

**Mistakes**: a movement cannot be changed or deleted. To correct one, record the opposite movement: an issue of the same quantity for a wrong receipt, or a receipt for a wrong issue. Then record the right one. A request sent twice records two movements, and is corrected in the same way.

## Movement history

The history shows how the stock of a product came about, and who recorded each movement and when. This endpoint needs a token.

| Request                       | Success                                                    |
| ----------------------------- | ---------------------------------------------------------- |
| `GET /products/:id/movements` | 200 with the newest movements, as `{ "movements": [...] }` |

The movements are sorted from newest to oldest, and each has the same form as when it was [recorded](#receipts-and-issues):

```json
{
  "movements": [
    {
      "id": 2,
      "kind": "issue",
      "quantity": 2.5,
      "comment": null,
      "recordedBy": "boris",
      "recordedAt": "2026-03-02T09:15:00.000Z"
    },
    {
      "id": 1,
      "kind": "receipt",
      "quantity": 12.5,
      "comment": "First delivery",
      "recordedBy": "anna",
      "recordedAt": "2026-03-01T20:30:00.000Z"
    }
  ]
}
```

- A product without movements has an empty list.
- Movements of a deactivated employee still show their username.
- An issue that was refused is not in the history. A mistake and the opposite movement that corrects it both are.

**Older movements**: a response has at most 100 movements. To load older ones, send the `id` of the last movement you received as `before`:

```sh
curl -H "Authorization: Bearer <token>" "http://localhost:3000/products/1/movements?before=101"
```

The response has only movements with a smaller id. Repeat this until the list is empty, which means that there are no more.

| Status | `error`                              | Cause                                                   |
| ------ | ------------------------------------ | ------------------------------------------------------- |
| 400    | `before must be a valid movement id` | `before` is not a valid id                              |
| 404    | `Not found`                          | The product does not exist, or the id is not a valid id |

## Configuration

To change a setting, copy `.env.example` to `.env` and edit it.

| Variable        | Default               | Meaning                                                 |
| --------------- | --------------------- | ------------------------------------------------------- |
| `PORT`          | `3000`                | Port the server listens on                              |
| `DATABASE_PATH` | `./data/inventory.db` | SQLite database file. The server creates it if missing. |
| `TRUST_PROXY`   | `0`                   | Number of reverse proxies in front of the server        |

The server exits with code 1 if a setting is invalid, the database cannot be opened, a migration fails or the port is taken.

### Reverse proxy

`TRUST_PROXY` tells the server where to find the client's IP address, which the login limit uses. Set it to the exact number of reverse proxies that requests pass through, usually `1`. Each proxy must add the address it received the request from to the `X-Forwarded-For` header.

- **`0` behind a proxy**: all clients share the proxy's address, and so share the count for a username. A stranger's failed logins can then lock an employee out.
- **Higher than the real number**: clients can make up their address and get past the login limit. The same happens if they can reach the server without going through the proxies.

## Commands

| Command                                    | What it does                                      |
| ------------------------------------------ | ------------------------------------------------- |
| `npm run dev`                              | Start the server and restart it when files change |
| `npm start`                                | Start the server                                  |
| `npm run employee:create <username>`       | Create an employee                                |
| `npm run employee:set-password <username>` | Set a new password for an employee                |
| `npm run employee:deactivate <username>`   | Deactivate an employee                            |
| `npm run employee:activate <username>`     | Activate a deactivated employee                   |
| `npm test`                                 | Run the tests                                     |
| `npm run typecheck`                        | Check types                                       |
| `npm run lint`                             | Run ESLint                                        |
| `npm run format`                           | Format the files with Prettier                    |
| `npm run format:check`                     | Check formatting without changing files           |
| `npm run db:generate`                      | Generate a migration from `src/db/schema.ts`      |

## Database

The server applies pending migrations from `drizzle/` when it starts. The `npm run employee:*` commands apply them too, so after an update, back up the database before starting the server or running a command. See [ADR 0001](docs/adr/0001-run-migrations-on-startup.md).

The database uses WAL mode, so SQLite keeps `-wal` and `-shm` files next to it. To back up the database, stop the server first, then copy the database file together with any `-wal` file.
