// Persistence boundary for the agent core. The runtime only talks to this
// interface; `stores/memory.ts` backs tests and local dev, `stores/drizzle.ts`
// backs Postgres (Neon in prod, PGlite in tests).

import type { ACTION_STATUSES, APPROVAL_CHANNELS, APPROVAL_DECISIONS, TRIGGER_TYPES } from "@/server/db/schema/agency"
import type { ActionKind, Level } from "./catalog"
import type { PolicyRule } from "./policy"

export type ActionStatus = (typeof ACTION_STATUSES)[number]
export type TriggerType = (typeof TRIGGER_TYPES)[number]
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number]
export type ApprovalChannel = (typeof APPROVAL_CHANNELS)[number]

export interface SourceRef {
  label: string
  type?: string
  id?: string
  href?: string
}

export interface ActionRecord {
  id: string
  userId: string
  parentActionId: string | null
  actionType: string
  kind: ActionKind
  status: ActionStatus
  levelApplied: Level
  title: string
  summary: string
  preview: Record<string, unknown> | null
  params: Record<string, unknown>
  paramsHash: string
  reasoning: string
  confidence: number | null
  triggerType: TriggerType
  triggerId: string | null
  tainted: boolean
  sources: SourceRef[]
  policyReason: string | null
  result: Record<string, unknown> | null
  error: string | null
  undo: Record<string, unknown> | null
  undoExpiresAt: Date | null
  workflowRunId: string | null
  executedAt: Date | null
  createdAt: Date
}

export type NewAction = Omit<
  ActionRecord,
  "id" | "createdAt" | "result" | "error" | "undo" | "undoExpiresAt" | "workflowRunId" | "executedAt"
> &
  Partial<Pick<ActionRecord, "result" | "error" | "undo" | "undoExpiresAt" | "workflowRunId" | "executedAt">>

/** The only columns that may change after insert (enforced by a DB trigger too). */
export type ActionLifecyclePatch = Partial<
  Pick<ActionRecord, "status" | "result" | "error" | "undo" | "undoExpiresAt" | "workflowRunId" | "executedAt">
>

export interface ApprovalRecord {
  id: string
  userId: string
  actionId: string
  hookToken: string
  expiresAt: Date
  decision: ApprovalDecision | null
  decidedVia: ApprovalChannel | null
  decidedAt: Date | null
  editedParams: Record<string, unknown> | null
  note: string | null
  createdAt: Date
}

export type NewApproval = Pick<ApprovalRecord, "hookToken" | "expiresAt">

export interface ApprovalDecisionPatch {
  decision: ApprovalDecision
  decidedVia: ApprovalChannel
  decidedAt: Date
  editedParams?: Record<string, unknown> | null
  note?: string | null
}

export interface AgentControls {
  killSwitch: boolean
  simulationMode: boolean
}

export interface AgentStore {
  getControls(userId: string): Promise<AgentControls>
  getPolicies(userId: string, actionType: string): Promise<PolicyRule[]>
  /** Counts actions of this type that actually ran (executing/done/undone) since `since`. */
  countExecuted(userId: string, actionType: string, since: Date): Promise<number>

  /** Inserts the action, plus its approval when given, atomically. */
  createAction(action: NewAction, approval?: NewApproval): Promise<{ action: ActionRecord; approval?: ApprovalRecord }>
  updateAction(id: string, patch: ActionLifecyclePatch): Promise<ActionRecord>
  getAction(id: string): Promise<ActionRecord | undefined>

  getApproval(id: string): Promise<ApprovalRecord | undefined>
  getApprovalByAction(actionId: string): Promise<ApprovalRecord | undefined>
  /**
   * Records a decision only if the approval is still open. Returns undefined
   * when someone else already decided (e.g. web and Telegram at the same time).
   */
  decideApproval(id: string, patch: ApprovalDecisionPatch): Promise<ApprovalRecord | undefined>
}
