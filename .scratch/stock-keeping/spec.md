# Stock keeping

**Status:** ready-for-agent

## Problem Statement

Employees can log in to the API, but it does not yet help them with their actual work: keeping track of what the shop has. They cannot see which products the shop keeps, how much of each is left, or how the stock got to that number. When a number looks wrong, nobody can tell who recorded what.

## Solution

Employees keep a list of products, each with a name, a SKU and a unit. They record a receipt when a product comes in and an issue when it goes out. The API shows the current stock of all products and the history of movements of each one, including which employee recorded each movement. It refuses an issue larger than the stock, so the stock is never negative.

The terms used here are defined in the glossary.

## User Stories

### Products

1. As an employee, I want to create a product with a name, a SKU and a unit, so that I can start tracking it.
2. As an employee, I want a new product to start with a stock of 0, so that every quantity in stock is explained by a movement.
3. As an employee, I want to record the quantity already on the shelf as an ordinary receipt, so that I can bring existing goods into the system.
4. As an employee, I want the API to refuse a SKU that is already taken, so that each SKU means one product.
5. As an employee, I want SKUs to be compared without regard to case, so that `Ab-1` and `AB-1` cannot become two products.
6. As an employee, I want extra spaces in a SKU to be removed, so that two SKUs that look the same are the same.
7. As an employee, I want the SKU shown in the case in which it was typed, so that it matches the label.
8. As an employee, I want several products to be able to share a name, so that I can tell them apart by SKU alone.
9. As an employee, I want to choose the unit from a fixed list, so that the same unit is never spelled in different ways.
10. As an employee, I want to see a single product with its stock, so that I can check it quickly.
11. As an employee, I want to change a product's name or SKU at any time, so that I can fix typos and follow relabelling.
12. As an employee, I want to change the unit of a product that has no movements, so that I can fix a mistake made when creating it.
13. As an employee, I want the API to refuse a new unit once the product has movements, so that recorded quantities keep their meaning.

### Archiving

14. As an employee, I want to archive a product the shop no longer keeps, so that it does not clutter the list.
15. As an employee, I want the API to refuse to archive a product that is still in stock, so that goods on the shelf do not vanish from the records.
16. As an employee, I want to list archived products, so that I can find an old one.
17. As an employee, I want to see an archived product and its history, so that past records remain available.
18. As an employee, I want the API to refuse movements and changes for an archived product, so that it stays as it was.
19. As an employee, I want an archived product to keep its SKU taken, so that the SKU never points to two products.
20. As an employee, I want to unarchive a product, so that I can use it again if the shop brings it back.
21. As an employee, I want archiving or unarchiving twice to succeed and change nothing, so that a repeated request does no harm.

### Movements

22. As an employee, I want to record a receipt, so that the stock grows by what came in.
23. As an employee, I want to record an issue for any reason, such as a sale, damage or loss, so that the stock shrinks by what went out.
24. As an employee, I want to add a comment to a movement, so that others understand why it happened.
25. As an employee, I want to leave the comment out, so that routine movements are quick to record.
26. As an employee, I want to record fractions of a kilogram, metre or litre, so that I can track goods sold by weight, length or volume.
27. As an employee, I want the API to refuse fractions of a piece, so that typing mistakes are caught.
28. As an employee, I want the API to refuse a quantity that is too precise instead of rounding it, so that the record is exactly what I entered.
29. As an employee, I want the API to refuse an absurdly large quantity, so that a barcode scanned into the wrong field does not ruin the stock.
30. As an employee, I want to see the new stock right after recording a movement, so that I notice a typing mistake at once.
31. As an employee, I want the API to refuse an issue larger than the stock, so that the stock is never negative.
32. As an employee, I want such a refusal to say how much is available, so that I can correct the quantity.
33. As an employee, I want to issue exactly all of the stock, so that a product can run out.
34. As an employee, I want two issues recorded at the same moment to be checked one after the other, so that together they cannot exceed the stock.
35. As an employee, I want to correct a mistake by recording the opposite movement, so that both the mistake and the correction stay visible.

### Stock and history

36. As an employee, I want to see the current stock of all products, so that I know what the shop has.
37. As an employee, I want products with a stock of 0 in that list, so that I see what ran out.
38. As an employee, I want the list sorted by name, so that I can find a product by eye.
39. As an employee, I want to see the movements of one product, newest first, so that I understand how its stock came about.
40. As an employee, I want to load older movements in portions, so that a long history stays fast.
41. As an employee, I want to see who recorded each movement and when, so that I know whom to ask.
42. As an employee, I want movements by a deactivated employee to keep their username, so that the history stays complete when someone leaves.
43. As an employee, I want the author to be taken from my login, so that nobody can record a movement in someone else's name.

### Access and errors

44. As the shop's owner, I want the stock endpoints to work only for logged-in employees, so that strangers cannot see or change the stock.
45. As an employee, I want every other employee to have the same rights, so that anyone on shift can do the work.
46. As a client developer, I want an error to name the rule that was broken, so that I can show the employee what to fix.
47. As a client developer, I want invalid data to be distinguishable from a conflict with the current state, so that I can handle them differently.

## Implementation Decisions

### Modules

- A **products** module and a **movements** module hold the rules and receive the database. HTTP handlers are thin: they parse the request, call a module and turn its result into a response.
- Endpoints are registered behind the existing authentication guard. The author of a movement comes from the authentication attached to the request.
- Request bodies are parsed only after authentication.
- No new dependencies are needed.

### Schema

- **Products**: id, name, SKU, unit, current stock and archiving time, which is empty unless archived. The SKU is stored as typed after its spaces are normalised, and is unique without regard to case.
- **Movements**: id, product, employee, kind (receipt or issue), quantity, optional comment and the time it was recorded. Movements are never updated or deleted. They need an index that serves the history of one product.
- Stock and quantities are stored as integer thousandths of the unit, so that sums are exact.
- The database itself also refuses a negative stock, as a safeguard behind the check in code.
- The schema change is one or more new migrations that only add tables and columns.

### Stock

- The current stock is stored with the product, as decided in ADR 0003.
- Recording a movement is one transaction: it checks the product, checks the stock, inserts the movement and updates the stock.
- Archiving checks the stock, and changing the unit checks for movements, in the same transaction as the change.

### Rules for values

| Value    | Rule                                                                                                                                                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name     | 1 to 200 characters after removing spaces at the ends. Need not be unique.                                                                                                                                                        |
| SKU      | 1 to 64 characters after removing spaces at the ends and replacing runs of spaces inside with one. Latin letters, digits, spaces, `.`, `_`, `-` and `/`. `AB 1` and `AB1` are different.                                           |
| Unit     | `piece`, `kilogram`, `metre` or `litre`                                                                                                                                                                                           |
| Quantity | A JSON number greater than 0 and at most 1,000,000. Whole for `piece`, at most 3 decimal places for the other units. Extra decimal places are refused, not rounded.                                                                |
| Comment  | Optional text of at most 500 characters after removing spaces at the ends. A comment that is missing, null, empty or only spaces is stored as no comment.                                                                                                            |

Lengths count characters, not UTF-16 units, as for passwords.

### API contract

| Request                        | Success                                      |
| ------------------------------ | -------------------------------------------- |
| `POST /products`               | 201 with the product                         |
| `GET /products`                | 200 with `{ "products": [...] }`             |
| `GET /products/:id`            | 200 with the product, also if it is archived |
| `PATCH /products/:id`          | 200 with the product                         |
| `POST /products/:id/archive`   | 200 with the product                         |
| `POST /products/:id/unarchive` | 200 with the product                         |
| `POST /products/:id/receipts`  | 201 with `{ "movement": {...}, "stock": 12.5 }` |
| `POST /products/:id/issues`    | 201 with `{ "movement": {...}, "stock": 12.5 }` |
| `GET /products/:id/movements`  | 200 with `{ "movements": [...] }`            |

- A **product** has `id`, `name`, `sku`, `unit`, `stock` and `archived` (true or false).
- A **movement** has `id`, `kind` (`receipt` or `issue`), `quantity`, `comment` (null if there is none), `recordedBy` (the username) and `recordedAt` (ISO 8601 in UTC).
- Creating a product takes `name`, `sku` and `unit`. Changing one takes any of them; fields left out stay as they are.
- Recording a movement takes `quantity` and optionally `comment`. The server sets the author and the time.
- Archiving and unarchiving take no body.
- Unknown fields in a body are ignored, as at login.
- `GET /products` returns the complete list of products that are not archived, including those with a stock of 0. With `?archived=true` it returns only archived products. The list is sorted by name without regard to case, in an order that also suits non-Latin names, and then by SKU.
- The history returns at most 100 movements, newest first by id. `?before=<movement id>` returns those with a smaller id. An empty list means there are no more.

### Errors

Errors keep the form `{ "error": "..." }`, in English.

| Status | Cause                                                                                                                                                     |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | Malformed JSON, a value that breaks its rule, or an invalid query parameter. The text names the broken rule.                                                |
| 401    | No valid token, as for every endpoint behind the guard                                                                                                    |
| 404    | The product does not exist, or the id in the address is not a valid id                                                                                    |
| 409    | The data is valid but the current state forbids it: the SKU is taken, the stock is too small, the product is archived, it still has stock when archiving, or it has movements when changing the unit |

- When the stock is too small, the response also has `available` with the current stock.
- Changing a product to the SKU or unit it already has is not a conflict. Changing only the case of its own SKU is allowed.

### Documentation

- The README describes the new endpoints, value rules and errors, and no longer says that the API has no stock endpoints.

## Testing Decisions

- There is one seam: HTTP requests to the app created with an in-memory SQLite database. The user confirmed it. The products and movements modules get no tests of their own.
- A good test sends requests as an employee would and checks only statuses, headers and bodies. It does not read tables or call internal functions, so the internals can change freely.
- Setup also goes through the API where it can. Employees are created and deactivated with the existing employee functions, because the API has no endpoint for that.
- Prior art: the login, logout and employee access tests, which already work this way, and their use of parameterised tests for lists of invalid values.
- Cases that deserve particular attention:
  - quantities at the limits, and sums such as 0.1 + 0.2 that must be exact
  - issuing exactly the stock, and slightly more than the stock
  - several issues sent in parallel that together exceed the stock
  - a refused issue leaves both the stock and the history unchanged
  - SKU conflicts that differ only in case or spaces, on creating and on changing
  - SKUs of archived products
  - every action that is forbidden for an archived product, and that works again after unarchiving
  - history that spans more than one portion
  - the author of a movement when several employees record them, and after one is deactivated
  - every new endpoint refuses a request without a token

## Out of Scope

- Purchase prices, selling prices and the value of the stock
- More than one warehouse or storage place
- Deliveries or other documents with several lines, and suppliers
- Movements with a date in the past
- A list of reasons for movements, and reports by reason
- Changing or deleting movements, and deleting products
- Protection against a movement being sent twice. A duplicate is corrected with an opposite movement.
- A record of who created, changed or archived a product
- Search, filters other than archived, and pages in the list of products
- The stock after each movement in the history
- Different rights for different employees

## Further Notes

- As every migration runs on startup (ADR 0001), back up the database before the update.
- If the stock ever disagrees with the history, the history is right and the stock can be recalculated from it (ADR 0003).
