import { eq } from "drizzle-orm";
import type { Authentication } from "../auth/authentication.ts";
import type { Database } from "../db/database.ts";
import {
  movements,
  products,
  type MovementKind,
  type Unit,
} from "../db/schema.ts";
import { InsufficientStockError, InvalidValueError } from "../errors.ts";

type MovementRow = typeof movements.$inferSelect;

/** Values as a client sent them, not checked yet. */
export interface MovementInput {
  quantity?: unknown;
  comment?: unknown;
}

export interface MovementContext {
  kind: MovementKind;
  productId: number;
  employee: Authentication["employee"];
}

/**
 * Records a movement and updates the stock of the product. Returns undefined if
 * the product does not exist. Throws an `InvalidValueError` if a value breaks its
 * rule and an `InsufficientStockError` if an issue is larger than the stock.
 */
export function recordMovement(
  db: Database,
  { kind, productId, employee }: MovementContext,
  input: MovementInput,
) {
  // "immediate" locks the database before the stock is read, so that no other
  // process can write to it between the check and the update.
  return db.transaction(
    (tx) => {
      const product = tx
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .get();
      if (product === undefined) {
        return undefined;
      }
      const quantity = parseQuantity(input.quantity, product.unit);
      const comment = parseComment(input.comment);

      if (kind === "issue" && quantity > product.stock) {
        throw new InsufficientStockError(product.stock / 1000);
      }
      const stock =
        kind === "receipt"
          ? product.stock + quantity
          : product.stock - quantity;

      const movement = tx
        .insert(movements)
        .values({
          productId,
          employeeId: employee.id,
          kind,
          quantity,
          comment,
          recordedAt: new Date(),
        })
        .returning()
        .get();
      tx.update(products)
        .set({ stock })
        .where(eq(products.id, productId))
        .run();
      return {
        movement: toMovement(movement, employee.username),
        stock: stock / 1000,
      };
    },
    { behavior: "immediate" },
  );
}

function toMovement(
  { id, kind, quantity, comment, recordedAt }: MovementRow,
  recordedBy: string,
) {
  return {
    id,
    kind,
    // Stored in thousandths of the unit.
    quantity: quantity / 1000,
    comment,
    recordedBy,
    recordedAt: recordedAt.toISOString(),
  };
}

/** Returns the quantity in thousandths of the unit. */
function parseQuantity(value: unknown, unit: Unit): number {
  const quantity = typeof value === "number" ? value : NaN;
  const thousandths = Math.round(quantity * 1000);
  // Binary fractions are inexact, so 1.005 * 1000 is not 1005. Dividing the
  // rounded number gives the same value back only if nothing was rounded off.
  const isExact =
    unit === "piece"
      ? Number.isInteger(quantity)
      : thousandths / 1000 === quantity;
  if (!isExact || quantity <= 0 || quantity > 1_000_000) {
    throw new InvalidValueError(
      unit === "piece"
        ? "Quantity must be a whole number greater than 0 and at most 1000000"
        : "Quantity must be a number greater than 0 and at most 1000000, with at most 3 decimal places",
    );
  }
  return thousandths;
}

function parseComment(value: unknown): string | null {
  const comment = typeof value === "string" ? value.trim() : (value ?? "");
  // Count characters, not UTF-16 units: an emoji is one character.
  if (typeof comment !== "string" || [...comment].length > 500) {
    throw new InvalidValueError(
      "Comment must be text of at most 500 characters",
    );
  }
  return comment === "" ? null : comment;
}
