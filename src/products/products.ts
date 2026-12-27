import { eq } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import { products, units } from "../db/schema.ts";
import { ConflictError, InvalidValueError } from "../errors.ts";

type ProductRow = typeof products.$inferSelect;
type Unit = (typeof units)[number];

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

export function findProduct(db: Database, id: number) {
  const row = db.select().from(products).where(eq(products.id, id)).get();
  return row && toProduct(row);
}

/** Returns all products, sorted by name and then by SKU. */
export function listProducts(db: Database) {
  return db
    .select()
    .from(products)
    .all()
    .map(toProduct)
    .sort(
      (a, b) =>
        collator.compare(a.name, b.name) || collator.compare(a.sku, b.sku),
    );
}

function toProduct({ id, name, sku, unit, stock }: ProductRow) {
  // The stock is stored in thousandths of the unit.
  return { id, name, sku, unit, stock: stock / 1000 };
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
