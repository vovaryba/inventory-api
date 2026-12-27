# 01: Create and view products

**What to build:** An employee creates a product with a name, a SKU and a unit, and sees it with a stock of 0, both on its own and in the list of all products. The API refuses invalid values and a SKU that is already taken. There are no movements yet; ticket 02 adds them.

See the [spec](../spec.md) for the full rules and API contract, and ADR 0003 for how the stock is stored.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] First, parsing a JSON body and answering 400 for a malformed one is moved out of the login code so that other endpoints can use it. Login behaves exactly as before, its tests pass unchanged, and body errors are still not logged.
- [ ] `POST /products` returns 201 with the product: `id`, `name`, `sku`, `unit` and `stock`, which is 0. The `archived` field comes with ticket 05.
- [ ] `GET /products/:id` returns the product. An unknown id and an id that is not valid both return 404.
- [ ] `GET /products` returns all products as `{ "products": [...] }`, sorted by name without regard to case, also for Cyrillic names, and then by SKU.
- [ ] Name, SKU and unit follow the value rules in the spec. A broken rule returns 400 with a text that names it. Lengths count characters, not UTF-16 units.
- [ ] Spaces at the ends of the name are removed. Spaces at the ends of the SKU are removed and runs of spaces inside it become one.
- [ ] A SKU that differs from an existing one only in case or extra spaces returns 409. The SKU is shown in the case in which it was typed.
- [ ] Two products can have the same name.
- [ ] Unknown fields in the body are ignored, so a product created with a `stock` field still starts at 0.
- [ ] The stock is stored as integer thousandths of the unit, and the database itself refuses a negative stock.
- [ ] All three endpoints return 401 without a valid token, and the body is parsed only after authentication.
- [ ] Tests go only through HTTP requests to the app, as the spec describes.
- [ ] The README describes these endpoints, the value rules and the errors, and no longer says that there are no stock endpoints.
