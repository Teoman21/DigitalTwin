// Every side-effecting action the twin can take, with its safety profile.
// Read-only tools (list events, read a thread) are not in the catalog: they
// never change anything, so they skip the policy engine and the audit log.
// Design notes: docs/agent-core.md §2

import type { ACTION_KINDS } from "@/server/db/schema/agency"

export type Level = 0 | 1 | 2 | 3 | 4
export type Risk = "low" | "medium" | "high" | "critical"
export type ActionKind = (typeof ACTION_KINDS)[number]

/** Hard guardrails from DIGITAL_TWIN.md §3. When one fires, the action can never run without approval. */
export type GuardrailId =
  | "money_above_threshold"
  | "permanent_delete"
  | "share_sensitive_with_new_contact"
  | "legal_commitment"
  | "first_contact_as_me"

export interface RateLimits {
  perHour?: number
  perDay?: number
}

export interface ActionDefinition {
  type: string
  kind: ActionKind
  /** Short human label, e.g. "Send email". */
  label: string
  risk: Risk
  /** Level used when no policy row exists. Everything starts at L0–L2 (spec §3). */
  defaultLevel: Level
  /** Highest level the user may promote this action to. */
  maxLevel: Level
  /** Whether the action can be reversed after it runs. */
  reversible: boolean
  /** How long the undo stays available after execution. */
  undoWindowMinutes?: number
  /** OAuth scopes the executing tool needs. */
  scopes: string[]
  /** Guardrails that are checked for this action type. */
  guardrails: GuardrailId[]
  limits?: RateLimits
  /** How long an approval request stays open. */
  approvalTtlHours: number
}

const HOUR = 60
const DAY = 24 * HOUR

const definitions = [
  // ── Email ────────────────────────────────────────────────────────────────
  {
    type: "email.archive",
    kind: "email",
    label: "Archive email",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/gmail.modify"],
    guardrails: [],
    limits: { perHour: 200 },
    approvalTtlHours: 72,
  },
  {
    type: "email.label",
    kind: "email",
    label: "Label email",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/gmail.modify"],
    guardrails: [],
    limits: { perHour: 200 },
    approvalTtlHours: 72,
  },
  {
    type: "email.trash",
    kind: "email",
    label: "Move email to trash",
    risk: "medium",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    // Gmail keeps trashed mail for 30 days.
    undoWindowMinutes: 29 * DAY,
    scopes: ["https://www.googleapis.com/auth/gmail.modify"],
    guardrails: [],
    limits: { perHour: 100 },
    approvalTtlHours: 72,
  },
  {
    type: "email.delete_permanent",
    kind: "email",
    label: "Permanently delete email",
    risk: "critical",
    defaultLevel: 2,
    maxLevel: 2,
    reversible: false,
    scopes: ["https://mail.google.com/"],
    guardrails: ["permanent_delete"],
    limits: { perDay: 50 },
    approvalTtlHours: 72,
  },
  {
    type: "email.draft",
    kind: "email",
    label: "Create email draft",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/gmail.compose"],
    guardrails: [],
    limits: { perHour: 30 },
    approvalTtlHours: 72,
  },
  {
    type: "email.send",
    kind: "email",
    label: "Send email as you",
    risk: "high",
    defaultLevel: 2,
    maxLevel: 4,
    // Gmail has no unsend. Undo for sends is a delayed-send window handled by the workflow.
    reversible: false,
    scopes: ["https://www.googleapis.com/auth/gmail.send"],
    guardrails: ["first_contact_as_me", "share_sensitive_with_new_contact", "legal_commitment"],
    limits: { perHour: 10, perDay: 50 },
    approvalTtlHours: 48,
  },
  {
    type: "email.unsubscribe",
    kind: "email",
    label: "Unsubscribe from sender",
    risk: "medium",
    defaultLevel: 2,
    maxLevel: 3,
    reversible: false,
    scopes: ["https://www.googleapis.com/auth/gmail.modify"],
    guardrails: [],
    limits: { perDay: 30 },
    approvalTtlHours: 7 * 24,
  },

  // ── Calendar ─────────────────────────────────────────────────────────────
  {
    type: "event.create",
    kind: "event",
    label: "Create calendar event",
    risk: "medium",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/calendar.events"],
    // Invites go out to attendees, so inviting a stranger counts as first contact.
    guardrails: ["first_contact_as_me", "legal_commitment"],
    limits: { perHour: 20 },
    approvalTtlHours: 48,
  },
  {
    type: "event.update",
    kind: "event",
    label: "Change calendar event",
    risk: "medium",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/calendar.events"],
    guardrails: ["first_contact_as_me"],
    limits: { perHour: 20 },
    approvalTtlHours: 48,
  },
  {
    type: "event.delete",
    kind: "event",
    label: "Delete calendar event",
    risk: "high",
    defaultLevel: 2,
    maxLevel: 3,
    // Restored from the snapshot taken before deletion.
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/calendar.events"],
    guardrails: [],
    limits: { perHour: 10 },
    approvalTtlHours: 48,
  },
  {
    type: "event.respond",
    kind: "event",
    label: "Accept or decline invite",
    risk: "medium",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: ["https://www.googleapis.com/auth/calendar.events"],
    guardrails: [],
    limits: { perHour: 20 },
    approvalTtlHours: 48,
  },

  // ── Tasks (built-in, no external scope) ─────────────────────────────────
  {
    type: "task.create",
    kind: "task",
    label: "Add task",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: [],
    guardrails: [],
    limits: { perHour: 50 },
    approvalTtlHours: 7 * 24,
  },
  {
    type: "task.update",
    kind: "task",
    label: "Update task",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: [],
    guardrails: [],
    limits: { perHour: 50 },
    approvalTtlHours: 7 * 24,
  },
  {
    type: "task.complete",
    kind: "task",
    label: "Complete task",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 7 * DAY,
    scopes: [],
    guardrails: [],
    limits: { perHour: 50 },
    approvalTtlHours: 7 * 24,
  },

  // ── Memory ───────────────────────────────────────────────────────────────
  {
    type: "memory.create",
    kind: "memory",
    label: "Remember something about you",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 30 * DAY,
    scopes: [],
    guardrails: [],
    limits: { perHour: 50 },
    approvalTtlHours: 7 * 24,
  },
  {
    type: "memory.update",
    kind: "memory",
    label: "Update a memory",
    risk: "low",
    defaultLevel: 2,
    maxLevel: 4,
    reversible: true,
    undoWindowMinutes: 30 * DAY,
    scopes: [],
    guardrails: [],
    limits: { perHour: 50 },
    approvalTtlHours: 7 * 24,
  },
  {
    type: "memory.delete",
    kind: "memory",
    label: "Forget a memory",
    risk: "medium",
    defaultLevel: 2,
    maxLevel: 2,
    reversible: false,
    scopes: [],
    guardrails: ["permanent_delete"],
    approvalTtlHours: 7 * 24,
  },

  // ── Money, bookings, jobs (tools come later; policy is defined now) ─────
  {
    type: "payment.pay",
    kind: "payment",
    label: "Make a payment",
    risk: "critical",
    defaultLevel: 2,
    maxLevel: 3,
    reversible: false,
    scopes: [],
    guardrails: ["money_above_threshold", "legal_commitment"],
    limits: { perDay: 3 },
    approvalTtlHours: 24,
  },
  {
    type: "booking.create",
    kind: "generic",
    label: "Book a reservation or appointment",
    risk: "high",
    defaultLevel: 2,
    maxLevel: 3,
    reversible: false,
    scopes: [],
    guardrails: ["money_above_threshold", "legal_commitment", "share_sensitive_with_new_contact"],
    limits: { perDay: 5 },
    approvalTtlHours: 24,
  },
  {
    type: "job.application.submit",
    kind: "generic",
    label: "Submit job application",
    risk: "critical",
    defaultLevel: 2,
    maxLevel: 3,
    reversible: false,
    scopes: [],
    guardrails: ["legal_commitment", "share_sensitive_with_new_contact"],
    limits: { perDay: 15 },
    approvalTtlHours: 7 * 24,
  },
] as const satisfies readonly ActionDefinition[]

export type ActionType = (typeof definitions)[number]["type"]

export const ACTION_CATALOG: Readonly<Record<ActionType, ActionDefinition>> = Object.freeze(
  Object.fromEntries(definitions.map((d) => [d.type, d])) as unknown as Record<ActionType, ActionDefinition>,
)

export const ACTION_TYPES = definitions.map((d) => d.type) as ActionType[]

export function getActionDefinition(type: string): ActionDefinition | undefined {
  return (ACTION_CATALOG as Record<string, ActionDefinition>)[type]
}

export const LEVEL_NAMES: Record<Level, string> = {
  0: "Observe",
  1: "Suggest",
  2: "Draft & Approve",
  3: "Act & Notify",
  4: "Fully Autonomous",
}
