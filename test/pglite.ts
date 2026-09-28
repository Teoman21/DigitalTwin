// In-process Postgres (WASM) with the same extensions as Neon, migrated with
// the real migration files. No server, no Docker, no cloud database.

import { PGlite } from "@electric-sql/pglite"
import { citext } from "@electric-sql/pglite/contrib/citext"
import { vector } from "@electric-sql/pglite-pgvector"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import * as schema from "@/server/db/schema"

export async function createTestDb() {
  const client = new PGlite({ extensions: { citext, vector } })
  const db = drizzle({ client, schema })
  await migrate(db, { migrationsFolder: "./drizzle" })
  return { client, db, close: () => client.close() }
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>

export async function seedUser(db: TestDb["db"], opts: { simulationMode?: boolean } = {}) {
  const [user] = await db.insert(schema.users).values({ email: "Teoman@Example.com" }).returning()
  await db.insert(schema.userProfile).values({ userId: user.id, simulationMode: opts.simulationMode ?? false })
  await db.insert(schema.systemState).values({ userId: user.id })
  return user
}
