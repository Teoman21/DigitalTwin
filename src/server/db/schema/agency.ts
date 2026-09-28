// Policy, audit log, approvals, kill switch. See docs/architecture.md §3.2 (Agency)

import { sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { id, oneOf, timestamps, tstz } from "./_shared"
import { users } from "./users"

export const ACTION_KINDS = ["email", "event", "task", "payment", "memory", "generic"] as const

export const ACTION_STATUSES = [
  "proposed",
  "pending_approval",
  "executing",
  "done",
  "failed",
  "denied",
  "expired",
  "undone",
  "simulated",
  "blocked",
  "superseded",
] as const

/** What started the action. "user" = a direct decision (approve, edit, undo) rather than the agent. */
export const TRIGGER_TYPES = ["chat", "email", "calendar", "cron", "user", "system"] as const

export const APPROVAL_DECISIONS = ["approved", "denied", "edited", "expired"] as const
export const APPROVAL_CHANNELS = ["web", "push", "telegram", "email", "system"] as const

export interface ActionSourceRef {
  label: string
  type?: string
  id?: string
  href?: string
}

/**
 * Autonomy level per action type (L0–L4), optionally narrowed by conditions,
 * e.g. { action_type: "event.accept", conditions: { from_domain: "northeastern.edu" } }.
 */
export const policies = pgTable(
  "policies",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Dotted action type, e.g. "email.send", "event.accept". */
    actionType: text("action_type").notNull(),
    /** 0 = Observe … 4 = Fully autonomous. */
    level: smallint("level").notNull().default(0),
    conditions: jsonb("conditions").$type<Record<string, unknown>>().notNull().default({}),
    /** Stable hash of `conditions`, so the same rule can't be stored twice. "" = no conditions. */
    conditionsHash: text("conditions_hash").notNull().default(""),
    /** Per-rule limits, e.g. { per_hour: 5 }. */
    limits: jsonb("limits").$type<Record<string, number>>().notNull().default({}),
    /** null = follow the global user_profile.simulation_mode. */
    simulate: boolean("simulate"),
    enabled: boolean("enabled").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    unique("policies_user_type_conditions_uq").on(t.userId, t.actionType, t.conditionsHash),
    check("policies_level_ck", sql`${t.level} between 0 and 4`),
  ],
)

/**
 * Append-only audit log of everything the agent proposed or did.
 * Deletes are blocked and the "what/why" columns are frozen by a trigger
 * (see the actions_append_only migration). An edited proposal becomes a new
 * row pointing at the original through parent_action_id.
 */
export const actions = pgTable(
  "actions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentActionId: uuid("parent_action_id").references((): AnyPgColumn => actions.id),
    actionType: text("action_type").notNull(),
    kind: text("kind", { enum: ACTION_KINDS }).notNull(),
    status: text("status", { enum: ACTION_STATUSES }).notNull().default("proposed"),
    levelApplied: smallint("level_applied").notNull(),

    title: text("title").notNull(),
    summary: text("summary").notNull(),
    preview: jsonb("preview").$type<Record<string, unknown>>(),
    params: jsonb("params").$type<Record<string, unknown>>().notNull(),
    /** Hash of params at proposal time; execution must match what was approved. */
    paramsHash: text("params_hash").notNull(),
    reasoning: text("reasoning").notNull(),
    confidence: real("confidence"),

    triggerType: text("trigger_type", { enum: TRIGGER_TYPES }).notNull(),
    triggerId: text("trigger_id"),
    /** True when outside content (email, web) influenced this action. Forces approval. */
    tainted: boolean("tainted").notNull().default(false),
    sources: jsonb("sources").$type<ActionSourceRef[]>().notNull().default([]),
    /** Why the policy engine chose this outcome, e.g. "L2 + tainted(email)". */
    policyReason: text("policy_reason"),

    result: jsonb("result").$type<Record<string, unknown>>(),
    error: text("error"),
    /** How to reverse the action, e.g. { type: "event.restore", snapshot: {...} }. */
    undo: jsonb("undo").$type<Record<string, unknown>>(),
    undoExpiresAt: tstz("undo_expires_at"),
    workflowRunId: text("workflow_run_id"),
    executedAt: tstz("executed_at"),
    ...timestamps(),
  },
  (t) => [
    index("actions_user_created_idx").on(t.userId, t.createdAt.desc()),
    // Rate limits and "you've approved 20 of these" counts.
    index("actions_user_type_created_idx").on(t.userId, t.actionType, t.createdAt.desc()),
    index("actions_open_idx")
      .on(t.userId, t.status)
      .where(sql`${t.status} in ('proposed', 'pending_approval', 'executing')`),
    check("actions_kind_ck", oneOf(t.kind, ACTION_KINDS)),
    check("actions_status_ck", oneOf(t.status, ACTION_STATUSES)),
    check("actions_trigger_type_ck", oneOf(t.triggerType, TRIGGER_TYPES)),
    check("actions_level_ck", sql`${t.levelApplied} between 0 and 4`),
    check("actions_confidence_ck", sql`${t.confidence} is null or ${t.confidence} between 0 and 1`),
  ],
)

/** L2 queue. Every approval belongs to exactly one action. */
export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actionId: uuid("action_id")
      .notNull()
      .unique()
      .references(() => actions.id),
    /** Token used to resume the waiting workflow. */
    hookToken: text("hook_token").notNull().unique(),
    expiresAt: tstz("expires_at").notNull(),
    decision: text("decision", { enum: APPROVAL_DECISIONS }),
    decidedVia: text("decided_via", { enum: APPROVAL_CHANNELS }),
    decidedAt: tstz("decided_at"),
    editedParams: jsonb("edited_params").$type<Record<string, unknown>>(),
    note: text("note"),
    ...timestamps(),
  },
  (t) => [
    index("approvals_pending_idx")
      .on(t.userId, t.expiresAt)
      .where(sql`${t.decision} is null`),
    check("approvals_decision_ck", sql`${t.decision} is null or ${oneOf(t.decision, APPROVAL_DECISIONS)}`),
    check("approvals_decided_via_ck", sql`${t.decidedVia} is null or ${oneOf(t.decidedVia, APPROVAL_CHANNELS)}`),
    check(
      "approvals_decided_consistency_ck",
      sql`(${t.decision} is null) = (${t.decidedAt} is null)`,
    ),
  ],
)

/** One row per user. The kill switch pauses every autonomous action immediately. */
export const systemState = pgTable("system_state", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  killSwitch: boolean("kill_switch").notNull().default(false),
  killSwitchAt: tstz("kill_switch_at"),
  killSwitchReason: text("kill_switch_reason"),
  ...timestamps(),
})
