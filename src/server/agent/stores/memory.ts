// In-memory AgentStore for tests and local development before the database exists.
// Mirrors the Postgres rules: lifecycle-only updates, no deletes, single decision per approval.

import { v7 as uuidv7 } from "uuid"
import type { PolicyRule } from "../policy"
import type {
  ActionLifecyclePatch,
  ActionRecord,
  AgentControls,
  AgentStore,
  ApprovalDecisionPatch,
  ApprovalRecord,
  NewAction,
  NewApproval,
} from "../store"

const EXECUTED_STATUSES = new Set(["executing", "done", "undone"])

export interface MemoryStoreSeed {
  controls?: Partial<AgentControls>
  policies?: (PolicyRule & { actionType: string })[]
}

export class MemoryAgentStore implements AgentStore {
  readonly actions = new Map<string, ActionRecord>()
  readonly approvals = new Map<string, ApprovalRecord>()
  controls: AgentControls
  policies: (PolicyRule & { actionType: string })[]

  constructor(seed: MemoryStoreSeed = {}, private readonly now: () => Date = () => new Date()) {
    this.controls = { killSwitch: false, simulationMode: false, ...seed.controls }
    this.policies = seed.policies ?? []
  }

  async getControls(): Promise<AgentControls> {
    return { ...this.controls }
  }

  async getPolicies(_userId: string, actionType: string): Promise<PolicyRule[]> {
    return this.policies.filter((p) => p.actionType === actionType).map((p) => ({ ...p }))
  }

  async countExecuted(userId: string, actionType: string, since: Date): Promise<number> {
    let n = 0
    for (const a of this.actions.values()) {
      if (a.userId === userId && a.actionType === actionType && EXECUTED_STATUSES.has(a.status) && a.createdAt >= since) n++
    }
    return n
  }

  async createAction(input: NewAction, approval?: NewApproval) {
    const action: ActionRecord = {
      result: null,
      error: null,
      undo: null,
      undoExpiresAt: null,
      workflowRunId: null,
      executedAt: null,
      ...structuredClone(input),
      id: uuidv7(),
      createdAt: this.now(),
    }
    this.actions.set(action.id, action)
    let approvalRecord: ApprovalRecord | undefined
    if (approval) {
      approvalRecord = {
        id: uuidv7(),
        userId: action.userId,
        actionId: action.id,
        hookToken: approval.hookToken,
        expiresAt: approval.expiresAt,
        decision: null,
        decidedVia: null,
        decidedAt: null,
        editedParams: null,
        note: null,
        createdAt: this.now(),
      }
      this.approvals.set(approvalRecord.id, approvalRecord)
    }
    return { action: structuredClone(action), approval: approvalRecord && { ...approvalRecord } }
  }

  async updateAction(id: string, patch: ActionLifecyclePatch): Promise<ActionRecord> {
    const current = this.actions.get(id)
    if (!current) throw new Error(`Action ${id} not found`)
    const next = { ...current, ...structuredClone(patch) }
    this.actions.set(id, next)
    return structuredClone(next)
  }

  async getAction(id: string) {
    const a = this.actions.get(id)
    return a && structuredClone(a)
  }

  async getApproval(id: string) {
    const a = this.approvals.get(id)
    return a && { ...a }
  }

  async getApprovalByAction(actionId: string) {
    for (const a of this.approvals.values()) if (a.actionId === actionId) return { ...a }
    return undefined
  }

  async decideApproval(id: string, patch: ApprovalDecisionPatch) {
    const current = this.approvals.get(id)
    if (!current || current.decision !== null) return undefined
    const next: ApprovalRecord = {
      ...current,
      decision: patch.decision,
      decidedVia: patch.decidedVia,
      decidedAt: patch.decidedAt,
      editedParams: patch.editedParams ?? null,
      note: patch.note ?? null,
    }
    this.approvals.set(id, next)
    return { ...next }
  }
}
