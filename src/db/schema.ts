import { sql } from "drizzle-orm";
import {
  check,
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
  },
  (table) => [
    // SQLite lowers only Latin letters, but a SKU has no others.
    uniqueIndex("products_sku_unique").on(sql`lower(${table.sku})`),
    check("products_stock_not_negative", sql`${table.stock} >= 0`),
  ],
);
