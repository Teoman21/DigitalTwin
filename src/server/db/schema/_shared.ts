// Column helpers and custom types shared by every table.
// Conventions: docs/architecture.md §3.1

import { customType, timestamp, uuid } from "drizzle-orm/pg-core"
import { sql, type AnyColumn, type SQL } from "drizzle-orm"
import { v7 as uuidv7 } from "uuid"

/** Case-insensitive text (requires the `citext` extension). Used for email addresses. */
export const citext = customType<{ data: string }>({
  dataType: () => "citext",
})

/** Raw bytes. Every `*_enc` column holds AES-GCM ciphertext produced by server/crypto. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
})

/** Time-sortable uuid v7 generated in the app; falls back to v4 for raw SQL inserts. */
export const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`)
    .$defaultFn(() => uuidv7())

export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date())

export const timestamps = () => ({
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

/** Nullable timestamptz column. */
export const tstz = (name: string) => timestamp(name, { withTimezone: true })

/**
 * `column IN ('a','b',…)` for check constraints. Values are inlined because
 * constraints can't take bind parameters; only pass trusted string literals.
 */
export const oneOf = (column: AnyColumn, values: readonly string[]): SQL =>
  sql`${column} in (${sql.raw(values.map((v) => `'${v}'`).join(", "))})`
