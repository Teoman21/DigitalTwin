// Connected accounts and per-resource sync cursors. See docs/architecture.md §4

import { sql } from "drizzle-orm"
import { boolean, check, index, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core"
import { bytea, citext, id, oneOf, timestamps, tstz } from "./_shared"
import { users } from "./users"

export const INTEGRATION_PROVIDERS = ["google"] as const
export const INTEGRATION_STATUSES = ["active", "needs_reauth", "revoked"] as const

export const integrations = pgTable(
  "integrations",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: INTEGRATION_PROVIDERS }).notNull(),
    accountEmail: citext("account_email").notNull(),
    scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
    // Tokens are encrypted by the app; they never reach the LLM or logs.
    accessTokenEnc: bytea("access_token_enc"),
    refreshTokenEnc: bytea("refresh_token_enc"),
    keyVersion: smallint("key_version"),
    tokenExpiresAt: tstz("token_expires_at"),
    status: text("status", { enum: INTEGRATION_STATUSES }).notNull().default("active"),
    lastError: text("last_error"),
    lastSyncedAt: tstz("last_synced_at"),
    ...timestamps(),
  },
  (t) => [
    unique("integrations_user_provider_account_uq").on(t.userId, t.provider, t.accountEmail),
    check("integrations_provider_ck", oneOf(t.provider, INTEGRATION_PROVIDERS)),
    check("integrations_status_ck", oneOf(t.status, INTEGRATION_STATUSES)),
  ],
)

export const syncState = pgTable(
  "sync_state",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    integrationId: uuid("integration_id")
      .notNull()
      .references(() => integrations.id, { onDelete: "cascade" }),
    /** "gmail" or "calendar:<calendarId>". */
    resource: text("resource").notNull(),
    /** Gmail historyId or Calendar syncToken. */
    cursor: text("cursor"),
    watchChannelId: text("watch_channel_id"),
    watchResourceId: text("watch_resource_id"),
    watchExpiresAt: tstz("watch_expires_at"),
    fullSyncRequired: boolean("full_sync_required").notNull().default(true),
    lastSyncedAt: tstz("last_synced_at"),
    lastError: text("last_error"),
    ...timestamps(),
  },
  (t) => [
    unique("sync_state_integration_resource_uq").on(t.integrationId, t.resource),
    // Daily cron renews watches that expire soon.
    index("sync_state_watch_expires_idx").on(t.watchExpiresAt),
  ],
)
