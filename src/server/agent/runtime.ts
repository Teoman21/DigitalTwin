// Agent runtime: the only path from "the agent wants to do X" to X happening.
// propose() → policy → audit row → execute | approval | suggestion | simulation | block
// decide()  → approval decision → execute the exact approved params
// undo()    → reverse a done action inside its undo window
// Design notes: docs/agent-core.md §4

import type { z } from "zod"
import { getActionDefinition, type ActionDefinition, type ActionType, type Level } from "./catalog"
import { hashParams, newHookToken } from "./hash"
import {
  evaluatePolicy,
  type GuardrailFacts,
  type MatchContext,
  type PolicyDecision,
  type PolicySettings,
} from "./policy"
import type {
  ActionRecord,
  ActionStatus,
  AgentStore,
  ApprovalChannel,
  ApprovalRecord,
  SourceRef,
  TriggerType,
} from "./store"

// ── Tool definitions ───────────────────────────────────────────────────────

export type ToolInput = Record<string, unknown>

export interface ExecutionResult {
  result: Record<string, unknown>
  /** Data needed to reverse the action later. Omit when there's nothing to undo. */
  undo?: Record<string, unknown>
}

export interface TwinToolDefinition<TInput extends ToolInput = ToolInput> {
  action: ActionType
  /** Shown to the model. */
  description: string
  inputSchema: z.ZodObject<z.ZodRawShape> & z.ZodType<TInput>
  /** Human-facing card text for the audit log, approvals, and chat. */
  describe(input: TInput): { title: string; summary: string; preview?: Record<string, unknown> }
  /** Facts for guardrails and fields for policy conditions (e.g. from_domain). */
  assess?(input: TInput, run: AgentRun): Promise<AssessResult> | AssessResult
  sources?(input: TInput): SourceRef[]
  execute(input: TInput, run: AgentRun): Promise<ExecutionResult>
  undo?(undo: Record<string, unknown>, run: AgentRun): Promise<void>
}

export interface AssessResult {
  facts?: GuardrailFacts
  match?: MatchContext
}

/** Identity helper that keeps the input type inferred from the schema. */
export function defineTwinTool<TSchema extends z.ZodObject<z.ZodRawShape>>(
  def: Omit<TwinToolDefinition<z.infer<TSchema>>, "inputSchema"> & { inputSchema: TSchema },
): TwinToolDefinition<z.infer<TSchema>> {
  return def as unknown as TwinToolDefinition<z.infer<TSchema>>
}

// ── Run context ────────────────────────────────────────────────────────────

/**
 * One agent run (a chat turn, a triage job, a cron brief). Taint is sticky:
 * once outside content enters the run, every later action in it is tainted.
 */
export interface AgentRun {
  readonly userId: string
  readonly trigger: { type: TriggerType; id?: string }
  readonly tainted: boolean
  readonly taintSources: readonly SourceRef[]
  markTainted(source: SourceRef): void
}

const UNTRUSTED_TRIGGERS: ReadonlySet<TriggerType> = new Set(["email", "calendar"])

export function createAgentRun(opts: {
  userId: string
  trigger: { type: TriggerType; id?: string }
  tainted?: boolean
}): AgentRun {
  const sources: SourceRef[] = []
  let tainted = opts.tainted ?? UNTRUSTED_TRIGGERS.has(opts.trigger.type)
  return {
    userId: opts.userId,
    trigger: opts.trigger,
    get tainted() {
      return tainted
    },
    get taintSources() {
      return sources
    },
    markTainted(source) {
      tainted = true
      sources.push(source)
    },
  }
}

// ── Results ────────────────────────────────────────────────────────────────

export type ProposeStatus = "done" | "failed" | "pending_approval" | "suggested" | "simulated" | "blocked"

export interface ActionOutcome {
  status: ProposeStatus
  actionId: string
  approvalId?: string
  title: string
  summary: string
  level: Level
  explanation: string
  result?: Record<string, unknown>
  error?: string
  /** Set when an undo toast should be shown. */
  undoUntil?: Date
}

export class AgentError extends Error {
  constructor(
    readonly code:
      | "unknown_action"
      | "unknown_tool"
      | "invalid_input"
      | "not_found"
      | "already_decided"
      | "expired"
      | "integrity"
      | "not_undoable",
    message: string,
  ) {
    super(message)
    this.name = "AgentError"
  }
}

// ── Runtime ────────────────────────────────────────────────────────────────

export interface AgentRuntimeOptions {
  store: AgentStore
  tools: TwinToolDefinition<ToolInput>[]
  settings?: Partial<PolicySettings>
  now?: () => Date
}

const OUTCOME_STATUS: Record<PolicyDecision["outcome"], ActionStatus> = {
  execute: "executing",
  approve: "pending_approval",
  suggest: "proposed",
  simulate: "simulated",
  block: "blocked",
}

const HOUR_MS = 3_600_000

export class AgentRuntime {
  private readonly store: AgentStore
  private readonly tools = new Map<string, TwinToolDefinition<ToolInput>>()
  private readonly settings?: Partial<PolicySettings>
  private readonly now: () => Date

  constructor(opts: AgentRuntimeOptions) {
    this.store = opts.store
    this.settings = opts.settings
    this.now = opts.now ?? (() => new Date())
    for (const tool of opts.tools) {
      if (!getActionDefinition(tool.action)) throw new AgentError("unknown_action", `${tool.action} is not in the catalog`)
      this.tools.set(tool.action, tool)
    }
  }

  getTool(action: string): TwinToolDefinition<ToolInput> | undefined {
    return this.tools.get(action)
  }

  /** The agent wants to do something. Policy decides what actually happens. */
  async propose(
    action: string,
    rawInput: unknown,
    meta: { reasoning: string; confidence?: number },
    run: AgentRun,
  ): Promise<ActionOutcome> {
    const { tool, def } = this.lookup(action)
    const parsed = tool.inputSchema.safeParse(rawInput)
    if (!parsed.success) throw new AgentError("invalid_input", parsed.error.message)
    const input = parsed.data as ToolInput

    const now = this.now()
    const [assessment, policies, controls, lastHour, lastDay] = await Promise.all([
      tool.assess?.(input, run) ?? {},
      this.store.getPolicies(run.userId, action),
      this.store.getControls(run.userId),
      this.store.countExecuted(run.userId, action, new Date(now.getTime() - HOUR_MS)),
      this.store.countExecuted(run.userId, action, new Date(now.getTime() - 24 * HOUR_MS)),
    ])

    const decision = evaluatePolicy({
      action: def,
      policies,
      match: assessment.match,
      facts: assessment.facts,
      tainted: run.tainted,
      confidence: meta.confidence,
      controls,
      usage: { lastHour, lastDay },
      settings: this.settings,
    })

    const card = tool.describe(input)
    const sources = [...(tool.sources?.(input) ?? []), ...run.taintSources]
    const { action: record, approval } = await this.store.createAction(
      {
        userId: run.userId,
        parentActionId: null,
        actionType: action,
        kind: def.kind,
        status: OUTCOME_STATUS[decision.outcome],
        levelApplied: decision.effectiveLevel,
        title: card.title,
        summary: card.summary,
        preview: decision.wouldHave ? { ...card.preview, wouldHave: decision.wouldHave } : (card.preview ?? null),
        params: input,
        paramsHash: hashParams(input),
        reasoning: meta.reasoning,
        confidence: meta.confidence ?? null,
        triggerType: run.trigger.type,
        triggerId: run.trigger.id ?? null,
        tainted: run.tainted,
        sources,
        policyReason: decision.explanation,
      },
      decision.outcome === "approve"
        ? { hookToken: newHookToken(), expiresAt: new Date(now.getTime() + def.approvalTtlHours * HOUR_MS) }
        : undefined,
    )

    const base = {
      actionId: record.id,
      title: record.title,
      summary: record.summary,
      level: decision.effectiveLevel,
      explanation: decision.explanation,
    }

    switch (decision.outcome) {
      case "execute":
        return this.execute(record, tool, def, run, decision.notify === "undo")
      case "approve":
        return { ...base, status: "pending_approval", approvalId: approval?.id }
      case "suggest":
        return { ...base, status: "suggested" }
      case "simulate":
        return { ...base, status: "simulated" }
      case "block":
        return { ...base, status: "blocked" }
    }
  }

  /** A human decided on a pending approval (web, push, Telegram, email). */
  async decide(
    approvalId: string,
    input: {
      decision: "approved" | "denied"
      via: ApprovalChannel
      editedParams?: Record<string, unknown>
      note?: string
    },
  ): Promise<ActionOutcome> {
    const approval = await this.store.getApproval(approvalId)
    if (!approval) throw new AgentError("not_found", `Approval ${approvalId} not found`)
    const original = await this.store.getAction(approval.actionId)
    if (!original) throw new AgentError("not_found", `Action ${approval.actionId} not found`)
    if (approval.decision !== null) throw new AgentError("already_decided", "This approval was already decided")

    const now = this.now()
    const { tool, def } = this.lookup(original.actionType)

    if (now > approval.expiresAt) {
      await this.claim(approval, { decision: "expired", decidedVia: "system", decidedAt: now })
      await this.store.updateAction(original.id, { status: "expired" })
      throw new AgentError("expired", "This approval expired")
    }

    if (input.decision === "denied") {
      await this.claim(approval, { decision: "denied", decidedVia: input.via, decidedAt: now, note: input.note })
      const denied = await this.store.updateAction(original.id, { status: "denied" })
      return this.outcomeOf(denied, "blocked", "Denied by you")
    }

    const run = createAgentRun({
      userId: original.userId,
      trigger: { type: "user", id: approval.id },
      tainted: original.tainted,
    })

    if (input.editedParams) {
      const parsed = tool.inputSchema.safeParse(input.editedParams)
      if (!parsed.success) throw new AgentError("invalid_input", parsed.error.message)
      const params = parsed.data as ToolInput
      await this.claim(approval, {
        decision: "edited",
        decidedVia: input.via,
        decidedAt: now,
        editedParams: params,
        note: input.note,
      })
      const card = tool.describe(params)
      const { action: edited } = await this.store.createAction({
        userId: original.userId,
        parentActionId: original.id,
        actionType: original.actionType,
        kind: original.kind,
        status: "executing",
        levelApplied: 2,
        title: card.title,
        summary: card.summary,
        preview: card.preview ?? null,
        params,
        paramsHash: hashParams(params),
        reasoning: original.reasoning,
        confidence: original.confidence,
        triggerType: "user",
        triggerId: approval.id,
        tainted: original.tainted,
        sources: original.sources,
        policyReason: "Edited and approved by you",
      })
      await this.store.updateAction(original.id, { status: "superseded", result: { supersededBy: edited.id } })
      return this.execute(edited, tool, def, run, def.reversible)
    }

    // Approve exactly what was proposed.
    if (hashParams(original.params) !== original.paramsHash) {
      throw new AgentError("integrity", "Stored parameters don't match what was approved")
    }
    await this.claim(approval, { decision: "approved", decidedVia: input.via, decidedAt: now, note: input.note })
    const executing = await this.store.updateAction(original.id, { status: "executing" })
    return this.execute(executing, tool, def, run, def.reversible)
  }

  /** Reverse a done action while its undo window is open. */
  async undo(actionId: string, opts: { userId: string }): Promise<ActionOutcome> {
    const action = await this.store.getAction(actionId)
    if (!action || action.userId !== opts.userId) throw new AgentError("not_found", `Action ${actionId} not found`)
    const { tool } = this.lookup(action.actionType)
    const now = this.now()
    if (
      action.status !== "done" ||
      !action.undo ||
      !tool.undo ||
      !action.undoExpiresAt ||
      now > action.undoExpiresAt
    ) {
      throw new AgentError("not_undoable", "This action can't be undone")
    }

    const run = createAgentRun({ userId: action.userId, trigger: { type: "user", id: action.id }, tainted: false })
    await tool.undo(action.undo, run)
    const undone = await this.store.updateAction(action.id, { status: "undone" })
    // The undo itself is audited as its own row.
    await this.store.createAction({
      userId: action.userId,
      parentActionId: action.id,
      actionType: "system.undo",
      kind: action.kind,
      status: "done",
      levelApplied: action.levelApplied,
      title: `Undo: ${action.title}`,
      summary: action.summary,
      preview: null,
      params: { actionId: action.id },
      paramsHash: hashParams({ actionId: action.id }),
      reasoning: "Undone by you",
      confidence: null,
      triggerType: "user",
      triggerId: action.id,
      tainted: false,
      sources: [],
      policyReason: null,
      executedAt: now,
    })
    return this.outcomeOf(undone, "done", "Undone")
  }

  // ── internals ────────────────────────────────────────────────────────────

  private lookup(action: string): { tool: TwinToolDefinition<ToolInput>; def: ActionDefinition } {
    const def = getActionDefinition(action)
    if (!def) throw new AgentError("unknown_action", `${action} is not in the catalog`)
    const tool = this.tools.get(action)
    if (!tool) throw new AgentError("unknown_tool", `No tool is registered for ${action}`)
    return { tool, def }
  }

  private async claim(approval: ApprovalRecord, patch: Parameters<AgentStore["decideApproval"]>[1]) {
    const decided = await this.store.decideApproval(approval.id, patch)
    if (!decided) throw new AgentError("already_decided", "This approval was already decided")
    return decided
  }

  private async execute(
    record: ActionRecord,
    tool: TwinToolDefinition<ToolInput>,
    def: ActionDefinition,
    run: AgentRun,
    offerUndo: boolean,
  ): Promise<ActionOutcome> {
    try {
      const { result, undo } = await tool.execute(record.params, run)
      const now = this.now()
      const undoable = def.reversible && undo !== undefined && tool.undo !== undefined
      const undoExpiresAt =
        undoable && def.undoWindowMinutes ? new Date(now.getTime() + def.undoWindowMinutes * 60_000) : null
      const done = await this.store.updateAction(record.id, {
        status: "done",
        result,
        undo: undoable ? undo : null,
        undoExpiresAt,
        executedAt: now,
      })
      return {
        ...this.outcomeOf(done, "done", done.policyReason ?? "Done"),
        result,
        undoUntil: offerUndo && undoExpiresAt ? undoExpiresAt : undefined,
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const failed = await this.store.updateAction(record.id, { status: "failed", error: message })
      return { ...this.outcomeOf(failed, "failed", `Failed: ${message}`), error: message }
    }
  }

  private outcomeOf(action: ActionRecord, status: ProposeStatus, explanation: string): ActionOutcome {
    return {
      status,
      actionId: action.id,
      title: action.title,
      summary: action.summary,
      level: action.levelApplied,
      explanation,
    }
  }
}
