# 03: View a product's movement history

**What to build:** An employee sees the movements of one product, newest first, with who recorded each one and when, and loads older ones in portions.

See the [spec](../spec.md) for the full rules and API contract.

**Blocked by:** 02 (Record receipts and issues)

**Status:** ready-for-agent

- [ ] `GET /products/:id/movements` returns `{ "movements": [...] }`, newest first by id. Each movement has the same form as in the response when it was recorded.
- [ ] Only movements of that product are returned. A product without movements returns an empty list.
- [ ] A response has at most 100 movements. `?before=<movement id>` returns those with a smaller id, so following it from portion to portion gives every movement exactly once. An empty list means there are no more.
- [ ] A `before` value that is not a valid id returns 400 with a text that names the problem.
- [ ] Movements recorded by different employees each show their own author. After an employee is deactivated, their movements still show their username.
- [ ] A refused issue does not appear in the history. A mistake and the opposite movement that corrects it both do.
- [ ] An unknown product returns 404.
- [ ] The query uses an index that serves the history of one product.
- [ ] The endpoint returns 401 without a valid token.
- [ ] Tests go only through HTTP requests to the app, as the spec describes.
- [ ] The README describes the history and how to load older movements.
