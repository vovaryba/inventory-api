# 04: Change a product

**What to build:** An employee corrects a product's name or SKU at any time, and its unit as long as the product has no movements.

See the [spec](../spec.md) for the full rules and API contract.

**Blocked by:** 02 (Record receipts and issues)

**Status:** ready-for-agent

- [ ] `PATCH /products/:id` takes any of `name`, `sku` and `unit` and returns 200 with the product. Fields that are left out stay as they are, and a body with none of them changes nothing.
- [ ] Values follow the same rules as when creating a product. A broken rule returns 400 and changes nothing.
- [ ] A SKU taken by another product, also in different case or with extra spaces, returns 409 and changes nothing, including the other fields in the request.
- [ ] A product's own SKU is not a conflict. Changing only its case works.
- [ ] The unit of a product without movements can be changed. With movements it returns 409, even if the stock is 0. Sending the unit the product already has is not a conflict.
- [ ] Checking for movements and changing the unit happen in one transaction.
- [ ] Unknown fields are ignored, so the stock cannot be changed this way.
- [ ] An unknown product returns 404.
- [ ] The endpoint returns 401 without a valid token.
- [ ] Tests go only through HTTP requests to the app, as the spec describes.
- [ ] The README describes changing a product and when the unit is fixed.
