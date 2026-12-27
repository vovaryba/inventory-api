# 05: Archive and unarchive products

**What to build:** An employee archives a product that the shop no longer keeps, once its stock is 0. It leaves the list of products but keeps its history and its SKU. Employees can list archived products and unarchive one if the shop brings it back.

See the [spec](../spec.md) for the full rules and API contract.

**Blocked by:** 02 (Record receipts and issues), 04 (Change a product)

**Status:** ready-for-agent

- [ ] `POST /products/:id/archive` and `POST /products/:id/unarchive` take no body and return 200 with the product.
- [ ] Every response with a product now has `archived`, true or false.
- [ ] Archiving a product with stock returns 409 and changes nothing. The check and the change happen in one transaction.
- [ ] Archiving an archived product, or unarchiving one that is not archived, succeeds and changes nothing.
- [ ] `GET /products` leaves archived products out. `?archived=true` returns only archived ones, in the same order, and `?archived=false` is the same as leaving it out. Any other value returns 400.
- [ ] `GET /products/:id` still returns an archived product. Its movements are kept and can be viewed once ticket 03 is done.
- [ ] Receipts, issues and changes for an archived product return 409 and change nothing. They work again after unarchiving.
- [ ] The SKU of an archived product stays taken, both when creating and when changing another product.
- [ ] Products that exist before the migration are not archived.
- [ ] An unknown product returns 404.
- [ ] Both endpoints return 401 without a valid token.
- [ ] Tests go only through HTTP requests to the app, as the spec describes.
- [ ] The README describes archiving, unarchiving and the list of archived products.
