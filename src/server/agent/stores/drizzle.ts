// Postgres-backed AgentStore. Works with any Drizzle Postgres driver
// (neon-serverless in the app, PGlite in tests).

import { and, count, eq, gte, inArray, isNull } from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"
import * as schema from "@/server/db/schema"
import type { Level } from "../catalog"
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

type AnyDb = PgDatabase<PgQueryResultHKT, typeof schema>

const { actions, approvals, policies, systemState, userProfile } = schema

function toAction(row: typeof actions.$inferSelect): ActionRecord {
  return {
    id: row.id,
    userId: row.userId,
    parentActionId: row.parentActionId,
    actionType: row.actionType,
    kind: row.kind,
    status: row.status,
    levelApplied: row.levelApplied as Level,
    title: row.title,
    summary: row.summary,
    preview: row.preview ?? null,
    params: row.params,
    paramsHash: row.paramsHash,
    reasoning: row.reasoning,
    confidence: row.confidence,
    triggerType: row.triggerType,
    triggerId: row.triggerId,
    tainted: row.tainted,
    sources: row.sources,
    policyReason: row.policyReason,
    result: row.result ?? null,
    error: row.error,
    undo: row.undo ?? null,
    undoExpiresAt: row.undoExpiresAt,
    workflowRunId: row.workflowRunId,
    executedAt: row.executedAt,
    createdAt: row.createdAt,
  }
}

function toApproval(row: typeof approvals.$inferSelect): ApprovalRecord {
  return {
    id: row.id,
    userId: row.userId,
    actionId: row.actionId,
    hookToken: row.hookToken,
    expiresAt: row.expiresAt,
    decision: row.decision,
    decidedVia: row.decidedVia,
    decidedAt: row.decidedAt,
    editedParams: row.editedParams ?? null,
    note: row.note,
    createdAt: row.createdAt,
  }
}

export class DrizzleAgentStore implements AgentStore {
  constructor(private readonly db: AnyDb) {}

  async getControls(userId: string): Promise<AgentControls> {
    const [state] = await this.db.select().from(systemState).where(eq(systemState.userId, userId))
    const [profile] = await this.db
      .select({ simulationMode: userProfile.simulationMode })
      .from(userProfile)
      .where(eq(userProfile.userId, userId))
    // Missing rows fail safe: paused off, but simulation on.
    return { killSwitch: state?.killSwitch ?? false, simulationMode: profile?.simulationMode ?? true }
  }

  async getPolicies(userId: string, actionType: string): Promise<PolicyRule[]> {
    const rows = await this.db
      .select()
      .from(policies)
      .where(and(eq(policies.userId, userId), eq(policies.actionType, actionType)))
    return rows.map((r) => ({
      id: r.id,
      level: r.level as Level,
      conditions: r.conditions as PolicyRule["conditions"],
      limits: r.limits,
      simulate: r.simulate,
      enabled: r.enabled,
    }))
  }

  async countExecuted(userId: string, actionType: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(actions)
      .where(
        and(
          eq(actions.userId, userId),
          eq(actions.actionType, actionType),
          inArray(actions.status, ["executing", "done", "undone"]),
          gte(actions.createdAt, since),
        ),
      )
    return row?.n ?? 0
  }

  async createAction(input: NewAction, approval?: NewApproval) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.insert(actions).values(input).returning()
      if (!approval) return { action: toAction(row) }
      const [appr] = await tx
        .insert(approvals)
        .values({ userId: row.userId, actionId: row.id, ...approval })
        .returning()
      return { action: toAction(row), approval: toApproval(appr) }
    })
  }

  async updateAction(id: string, patch: ActionLifecyclePatch): Promise<ActionRecord> {
    const [row] = await this.db.update(actions).set(patch).where(eq(actions.id, id)).returning()
    if (!row) throw new Error(`Action ${id} not found`)
    return toAction(row)
  }

  async getAction(id: string) {
    const [row] = await this.db.select().from(actions).where(eq(actions.id, id))
    return row && toAction(row)
  }

  async getApproval(id: string) {
    const [row] = await this.db.select().from(approvals).where(eq(approvals.id, id))
    return row && toApproval(row)
  }

  async getApprovalByAction(actionId: string) {
    const [row] = await this.db.select().from(approvals).where(eq(approvals.actionId, actionId))
    return row && toApproval(row)
  }

  async decideApproval(id: string, patch: ApprovalDecisionPatch) {
    const [row] = await this.db
      .update(approvals)
      .set({
        decision: patch.decision,
        decidedVia: patch.decidedVia,
        decidedAt: patch.decidedAt,
        editedParams: patch.editedParams ?? null,
        note: patch.note ?? null,
      })
      // Only the first decision wins.
      .where(and(eq(approvals.id, id), isNull(approvals.decision)))
      .returning()
    return row && toApproval(row)
  }
}
