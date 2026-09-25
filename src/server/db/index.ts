import "server-only"

import { drizzle } from "drizzle-orm/neon-serverless"
import * as schema from "./schema"

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.")
}

// Pooled connection over WebSockets: supports interactive transactions
// (e.g. inserting an action and its approval together).
export const db = drizzle({ connection: process.env.DATABASE_URL, schema })

export type Db = typeof db
export { schema }
