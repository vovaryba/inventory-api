# Inventory

Inventory management for a small shop: who works with the stock and what they keep track of.

## Language

**Employee**:
A person who works at the shop and keeps track of its stock. All employees have the same rights.
_Avoid_: User, worker, account

**Deactivated employee**:
An employee who may no longer use the system, for example because they left the shop. Their record remains.
_Avoid_: Deleted employee, blocked employee

**Product**:
A kind of goods the shop keeps in stock, with a name, a SKU and a unit.
_Avoid_: Item, article, goods

**SKU**:
The unique code that employees give a product. Upper and lower case are treated the same.
_Avoid_: Article number, product code, barcode

**Unit**:
What a product's quantity is measured in: pieces, kilograms, metres or litres.
_Avoid_: Measure, unit of measure

**Archived product**:
A product the shop no longer keeps. Its record and movements remain, and its SKU stays taken.
_Avoid_: Deleted product, inactive product

**Movement**:
A receipt or an issue of a quantity of one product, recorded by an employee. It never changes once recorded; a mistake is corrected by recording an opposite movement.
_Avoid_: Transaction, operation, stock change

**Receipt**:
A movement that adds a quantity of a product to the stock.
_Avoid_: Delivery, purchase, income

**Issue**:
A movement that takes a quantity of a product out of the stock for any reason, such as a sale, damage or loss.
_Avoid_: Write-off, sale, expense

**Stock**:
The quantity of a product the shop has now: all its receipts minus all its issues. It is never negative.
_Avoid_: Balance, inventory level, remainder
