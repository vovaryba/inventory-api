import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const employees = sqliteTable("employees", {
  id: integer().primaryKey({ autoIncrement: true }),
  // Always in lower case, so that the unique constraint ignores case.
  username: text().notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  // Empty while the employee is active.
  deactivatedAt: integer("deactivated_at", { mode: "timestamp_ms" }),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  employeeId: integer("employee_id")
    .notNull()
    .references(() => employees.id),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const units = ["piece", "kilogram", "metre", "litre"] as const;
export type Unit = (typeof units)[number];

export const products = sqliteTable(
  "products",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    name: text().notNull(),
    // As typed, apart from spaces. The unique index ignores case.
    sku: text().notNull(),
    unit: text({ enum: units }).notNull(),
    // In thousandths of the unit, so that sums are exact.
    stock: integer().notNull().default(0),
    // Empty unless the product is archived.
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    // SQLite lowers only Latin letters, but a SKU has no others.
    uniqueIndex("products_sku_unique").on(sql`lower(${table.sku})`),
    check("products_stock_not_negative", sql`${table.stock} >= 0`),
  ],
);

export const movementKinds = ["receipt", "issue"] as const;
export type MovementKind = (typeof movementKinds)[number];

// Rows are never updated or deleted.
export const movements = sqliteTable(
  "movements",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    employeeId: integer("employee_id")
      .notNull()
      .references(() => employees.id),
    kind: text({ enum: movementKinds }).notNull(),
    // In thousandths of the unit, like the stock.
    quantity: integer().notNull(),
    comment: text(),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    // Serves the history of one product, which is ordered by id.
    index("movements_product_id_id").on(table.productId, table.id),
    check("movements_quantity_positive", sql`${table.quantity} > 0`),
  ],
);
