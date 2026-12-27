# Store the current stock with the product

Each product stores its current stock as a number, although the same number could be calculated from its movements. Recording a movement updates it in the same transaction, which also rejects an issue larger than the stock. Reading the stock of all products then costs the same however long their history grows.

## Considered Options

- **Calculate the stock from movements on each read**: the stock can never disagree with the history, but reads slow down as movements accumulate.

## Consequences

- The stock and the history can disagree if anything changes one without the other. All code that records movements must go through the same transaction, and nobody should edit either by hand in the database.
- The movements remain the full record, so the stock can be recalculated from them if the two ever disagree.
