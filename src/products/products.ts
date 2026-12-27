import { and, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { movements, products, units, type Unit } from "../db/schema.ts";
import {
  ArchivedProductError,
  ConflictError,
  InvalidValueError,
} from "../errors.ts";

type ProductRow = typeof products.$inferSelect;

// Sorts in any alphabet and ignores case, which SQLite does only for Latin
// letters. The locale is fixed so that the order does not depend on the server.
const collator = new Intl.Collator("en", { sensitivity: "accent" });

/** Values as a client sent them, not checked yet. */
export interface ProductInput {
  name?: unknown;
  sku?: unknown;
  unit?: unknown;
}

/**
 * Creates a product with a stock of 0. Throws an `InvalidValueError` if a value
 * breaks its rule and a `ConflictError` if the SKU is taken.
 */
export function createProduct(db: Database, input: ProductInput) {
  const name = parseName(input.name);
  const sku = parseSku(input.sku);
  const unit = parseUnit(input.unit);

  const row = db
    .insert(products)
    .values({ name, sku, unit })
    // Only the SKU can conflict. Other broken constraints still throw.
    .onConflictDoNothing()
    .returning()
    .get();
  // Drizzle types the row as always present, but a conflict returns none.
  if ((row as typeof row | undefined) === undefined) {
    throw new ConflictError(`SKU "${sku}" is already taken`);
  }
  return toProduct(row);
}

/**
 * Changes the fields that are in `input` and leaves the others as they are.
 * Returns undefined if the product does not exist. Throws an `InvalidValueError`
 * if a value breaks its rule and a `ConflictError` if the product is archived,
 * the SKU is taken or the unit would change although the product has movements.
 */
export function changeProduct(db: Database, id: number, input: ProductInput) {
  // "immediate" locks the database before the checks, so that no other process
  // can record a movement or take the SKU between them and the update.
  return db.transaction(
    (tx) => {
      const product = tx
        .select()
        .from(products)
        .where(eq(products.id, id))
        .get();
      if (product === undefined) {
        return undefined;
      }
      const name =
        input.name === undefined ? product.name : parseName(input.name);
      const sku = input.sku === undefined ? product.sku : parseSku(input.sku);
      const unit =
        input.unit === undefined ? product.unit : parseUnit(input.unit);

      if (product.archivedAt !== null) {
        throw new ArchivedProductError();
      }
      const skuOwner = tx
        .select({ id: products.id })
        .from(products)
        // Compares SKUs in the same way as the unique index, which serves this.
        .where(
          and(
            eq(sql`lower(${products.sku})`, sku.toLowerCase()),
            ne(products.id, id),
          ),
        )
        .get();
      if (skuOwner !== undefined) {
        throw new ConflictError(`SKU "${sku}" is already taken`);
      }
      if (unit !== product.unit && hasMovements(tx, id)) {
        throw new ConflictError(
          "Unit cannot be changed because the product has movements",
        );
      }

      const row = tx
        .update(products)
        .set({ name, sku, unit })
        .where(eq(products.id, id))
        .returning()
        .get();
      return toProduct(row);
    },
    { behavior: "immediate" },
  );
}

/**
 * Archives a product, or leaves it as it is if it is already archived. Returns
 * undefined if the product does not exist. Throws a `ConflictError` if it has
 * stock.
 */
export function archiveProduct(db: Database, id: number) {
  // "immediate" locks the database before the stock is read, so that no other
  // process can record a receipt between the check and the update.
  return db.transaction(
    (tx) => {
      const product = tx
        .select()
        .from(products)
        .where(eq(products.id, id))
        .get();
      if (product === undefined) {
        return undefined;
      }
      if (product.archivedAt !== null) {
        return toProduct(product);
      }
      if (product.stock > 0) {
        throw new ConflictError(
          "Product cannot be archived because it has stock",
        );
      }
      const row = tx
        .update(products)
        .set({ archivedAt: new Date() })
        .where(eq(products.id, id))
        .returning()
        .get();
      return toProduct(row);
    },
    { behavior: "immediate" },
  );
}

/**
 * Unarchives a product, or leaves it as it is if it is not archived. Returns
 * undefined if the product does not exist.
 */
export function unarchiveProduct(db: Database, id: number) {
  const row = db
    .update(products)
    .set({ archivedAt: null })
    .where(eq(products.id, id))
    .returning()
    .get();
  // Drizzle types the row as always present, but an unknown id returns none.
  return (row as typeof row | undefined) && toProduct(row);
}

export function findProduct(db: Database, id: number) {
  const row = db.select().from(products).where(eq(products.id, id)).get();
  return row && toProduct(row);
}

/**
 * Returns the products that are not archived, or only the archived ones, sorted
 * by name and then by SKU. `archived` is the value as a client sent it. Throws an
 * `InvalidValueError` if it is given and is neither "true" nor "false".
 */
export function listProducts(db: Database, archived: unknown) {
  const onlyArchived = archived !== undefined && parseArchived(archived);
  return db
    .select()
    .from(products)
    .where(
      onlyArchived
        ? isNotNull(products.archivedAt)
        : isNull(products.archivedAt),
    )
    .all()
    .map(toProduct)
    .sort(
      (a, b) =>
        collator.compare(a.name, b.name) || collator.compare(a.sku, b.sku),
    );
}

function hasMovements(db: Pick<Database, "select">, productId: number) {
  const movement = db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.productId, productId))
    .limit(1)
    .get();
  return movement !== undefined;
}

function toProduct({ id, name, sku, unit, stock, archivedAt }: ProductRow) {
  return {
    id,
    name,
    sku,
    unit,
    // Stored in thousandths of the unit.
    stock: stock / 1000,
    archived: archivedAt !== null,
  };
}

function parseArchived(value: unknown): boolean {
  if (value !== "true" && value !== "false") {
    throw new InvalidValueError("archived must be true or false");
  }
  return value === "true";
}

function parseName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  // Count characters, not UTF-16 units: an emoji is one character.
  const length = [...name].length;
  if (length < 1 || length > 200) {
    throw new InvalidValueError("Name must have 1 to 200 characters");
  }
  return name;
}

function parseSku(value: unknown): string {
  const sku = typeof value === "string" ? value.trim().replace(/ +/g, " ") : "";
  if (!/^[A-Za-z0-9 ._/-]{1,64}$/.test(sku)) {
    throw new InvalidValueError(
      "SKU must have 1 to 64 characters: Latin letters, digits, spaces, '.', '_', '-' and '/'",
    );
  }
  return sku;
}

function parseUnit(value: unknown): Unit {
  const unit = units.find((known) => known === value);
  if (unit === undefined) {
    throw new InvalidValueError(`Unit must be one of: ${units.join(", ")}`);
  }
  return unit;
}
