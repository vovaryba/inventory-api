# 02: Record receipts and issues

**What to build:** An employee records a receipt when a product comes in and an issue when it goes out, with an optional comment, and at once sees the new stock. The API refuses an issue larger than the stock and says how much is available. The history endpoint comes with ticket 03.

See the [spec](../spec.md) for the full rules and API contract, and ADR 0003 for how the stock is stored.

**Blocked by:** 01 (Create and view products)

**Status:** ready-for-agent

- [ ] `POST /products/:id/receipts` and `POST /products/:id/issues` return 201 with `movement` and the new `stock`. The movement has `id`, `kind`, `quantity`, `comment`, `recordedBy` and `recordedAt`, as in the spec.
- [ ] `GET /products` and `GET /products/:id` show the new stock.
- [ ] The quantity follows the value rules in the spec: greater than 0, at most 1,000,000, whole for `piece` and at most 3 decimal places for the other units. Anything else, including a number sent as text, returns 400 with a text that names the rule. Nothing is rounded.
- [ ] Sums are exact: receipts of 0.1 and 0.2 give a stock of 0.3.
- [ ] The comment is optional and has at most 500 characters. One that is missing, null, empty or only spaces is returned as null.
- [ ] An issue of exactly the stock succeeds and leaves 0.
- [ ] An issue larger than the stock returns 409 with `available`, and leaves the stock unchanged.
- [ ] Issues sent in parallel that together exceed the stock cannot all succeed, and the stock never becomes negative.
- [ ] Checking the stock, inserting the movement and updating the stock happen in one transaction.
- [ ] The author is the logged-in employee and the time comes from the server. Fields in the body that try to set either are ignored.
- [ ] An unknown product returns 404.
- [ ] Both endpoints return 401 without a valid token.
- [ ] Tests go only through HTTP requests to the app, as the spec describes.
- [ ] The README describes recording receipts and issues, the quantity rules, the errors, and how to enter the initial stock and correct a mistake.
