// Identity & settings. See docs/database.md §3.1

import { boolean, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core"
import { citext, id, timestamps } from "./_shared"

export const users = pgTable("users", {
  id: id(),
  /** Subject id from the login provider (Clerk / Auth.js). */
  authProviderId: text("auth_provider_id").unique(),
  email: citext("email").notNull().unique(),
  ...timestamps(),
})

export interface WorkingHours {
  /** Day key → list of [start, end] "HH:mm" ranges in the profile timezone. */
  [day: string]: [string, string][]
}

export interface ToneProfile {
  formality?: "casual" | "neutral" | "formal"
  emoji?: boolean
  signoff?: string
  samples?: string[]
}

export const userProfile = pgTable("user_profile", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: text("display_name"),
  /** IANA timezone, e.g. "America/New_York". */
  timezone: text("timezone").notNull().default("America/New_York"),
  workingHours: jsonb("working_hours").$type<WorkingHours>(),
  tone: jsonb("tone").$type<ToneProfile>(),
  prefs: jsonb("prefs").$type<Record<string, unknown>>().notNull().default({}),
  /** Global master switch: while on, every action is logged as "simulated" instead of executed. */
  simulationMode: boolean("simulation_mode").notNull().default(true),
  ...timestamps(),
})
