// The policy engine: decides what happens to every side-effecting tool call.
// Pure function, no I/O. Callers gather the inputs (policies, usage counts,
// controls) and persist the result. Design notes: docs/agent-core.md §3

import type { ActionDefinition, GuardrailId, Level, RateLimits } from "./catalog"

export type Outcome = "execute" | "approve" | "suggest" | "simulate" | "block"

export type ConditionValue = string | number | boolean | null
export type Conditions = Record<string, ConditionValue | ConditionValue[]>
export type MatchContext = Record<string, ConditionValue | undefined>

export interface PolicyRule {
  id: string
  level: Level
  /** Every key must match the context. Arrays mean "any of". Empty = matches everything. */
  conditions: Conditions
  limits: RateLimits
  /** null = follow the global simulation switch. */
  simulate: boolean | null
  enabled: boolean
}

/** Facts about this specific call, computed by the tool before evaluation. */
export interface GuardrailFacts {
  amountUsd?: number
  permanentDelete?: boolean
  sharesSensitiveData?: boolean
  recipientIsNew?: boolean
  firstContact?: boolean
  legalCommitment?: boolean
}

export interface PolicySettings {
  /** Payments above this need approval, no matter the policy. */
  moneyThresholdUsd: number
  /** Below this confidence the action needs approval. */
  minConfidence: number
}

export const DEFAULT_POLICY_SETTINGS: PolicySettings = {
  moneyThresholdUsd: 0,
  minConfidence: 0.75,
}

export interface EvaluateInput {
  action: ActionDefinition
  policies: PolicyRule[]
  match?: MatchContext
  facts?: GuardrailFacts
  /** True when outside content (email, web page, document) influenced this call. */
  tainted: boolean
  /** Model-reported confidence, 0..1. */
  confidence?: number
  controls: { killSwitch: boolean; simulationMode: boolean }
  /** Executions of this action type already counted in each window. */
  usage: { lastHour: number; lastDay: number }
  settings?: Partial<PolicySettings>
}

export type ReasonCode =
  | "no_policy_default"
  | "policy_matched"
  | "policy_disabled"
  | "level_clamped"
  | "observe_only"
  | "suggest_only"
  | `guardrail:${GuardrailId}`
  | "tainted_high_risk"
  | "low_confidence"
  | "rate_limit_hour"
  | "rate_limit_day"
  | "kill_switch"
  | "simulation"

export interface Reason {
  code: ReasonCode
  message: string
}

export interface PolicyDecision {
  outcome: Outcome
  /** Level from the matched policy (or the catalog default), after clamping to maxLevel. */
  configuredLevel: Level
  /** Level actually applied after guardrails and caps. */
  effectiveLevel: Level
  policyId: string | null
  /** For simulated decisions: what would have happened for real. */
  wouldHave?: "execute" | "approve"
  /** After execution: undo toast (L3), digest only (L4). */
  notify: "undo" | "digest" | "none"
  reasons: Reason[]
  /** One-line summary for the audit log and "Why?" popovers. */
  explanation: string
}

const APPROVAL: Level = 2

/** Pick the most specific enabled-or-disabled rule whose conditions all match. */
export function resolvePolicy(policies: PolicyRule[], match: MatchContext = {}): PolicyRule | undefined {
  let best: PolicyRule | undefined
  let bestSpecificity = -1
  for (const rule of policies) {
    if (!matchesConditions(rule.conditions, match)) continue
    const specificity = Object.keys(rule.conditions).length
    if (specificity > bestSpecificity) {
      best = rule
      bestSpecificity = specificity
    }
  }
  return best
}

export function matchesConditions(conditions: Conditions, match: MatchContext): boolean {
  return Object.entries(conditions).every(([key, expected]) => {
    const actual = match[key]
    if (actual === undefined) return false
    return Array.isArray(expected) ? expected.includes(actual) : expected === actual
  })
}

function firedGuardrails(action: ActionDefinition, facts: GuardrailFacts, settings: PolicySettings): Reason[] {
  const reasons: Reason[] = []
  for (const id of action.guardrails) {
    const fired = checkGuardrail(id, facts, settings)
    if (fired) reasons.push({ code: `guardrail:${id}`, message: fired })
  }
  return reasons
}

function checkGuardrail(id: GuardrailId, facts: GuardrailFacts, settings: PolicySettings): string | null {
  switch (id) {
    case "money_above_threshold":
      // Unknown amount on a money action is treated as above the threshold.
      if (facts.amountUsd === undefined || facts.amountUsd > settings.moneyThresholdUsd) {
        return `Spends money above your $${settings.moneyThresholdUsd} threshold`
      }
      return null
    case "permanent_delete":
      return facts.permanentDelete !== false ? "Deletes data permanently" : null
    case "share_sensitive_with_new_contact":
      return facts.sharesSensitiveData && facts.recipientIsNew
        ? "Shares sensitive information with someone new"
        : null
    case "legal_commitment":
      return facts.legalCommitment ? "Makes a legal or contractual commitment" : null
    case "first_contact_as_me":
      return facts.firstContact ? "Messages someone for the first time as you" : null
  }
}

export function evaluatePolicy(input: EvaluateInput): PolicyDecision {
  const settings = { ...DEFAULT_POLICY_SETTINGS, ...input.settings }
  const { action } = input
  const reasons: Reason[] = []

  // 1. Resolve the configured level.
  const rule = resolvePolicy(input.policies, input.match)
  let configured: Level = rule ? rule.level : action.defaultLevel
  reasons.push(
    rule
      ? { code: "policy_matched", message: `Your rule sets ${action.label.toLowerCase()} to L${rule.level}` }
      : { code: "no_policy_default", message: `Default for ${action.label.toLowerCase()} is L${action.defaultLevel}` },
  )
  if (configured > action.maxLevel) {
    configured = action.maxLevel
    reasons.push({ code: "level_clamped", message: `${action.label} can't go above L${action.maxLevel}` })
  }

  const base = { configuredLevel: configured, policyId: rule?.id ?? null }

  if (rule && !rule.enabled) {
    reasons.push({ code: "policy_disabled", message: `You turned off ${action.label.toLowerCase()}` })
    return finish({ ...base, outcome: "block", effectiveLevel: configured, notify: "none", reasons })
  }

  // 2. L0 / L1 never execute.
  if (configured === 0) {
    reasons.push({ code: "observe_only", message: "Set to observe only" })
    return finish({ ...base, outcome: "block", effectiveLevel: 0, notify: "none", reasons })
  }
  if (configured === 1) {
    reasons.push({ code: "suggest_only", message: "Set to suggest only; you do it yourself" })
    return finish({ ...base, outcome: "suggest", effectiveLevel: 1, notify: "none", reasons })
  }

  // 3. Caps: anything below forces human approval.
  const caps: Reason[] = [...firedGuardrails(action, input.facts ?? {}, settings)]

  if (input.tainted && (action.risk === "high" || action.risk === "critical")) {
    caps.push({ code: "tainted_high_risk", message: "Triggered by outside content, and this action is high-risk" })
  }
  if (input.confidence !== undefined && input.confidence < settings.minConfidence) {
    caps.push({ code: "low_confidence", message: `Confidence ${Math.round(input.confidence * 100)}% is below ${Math.round(settings.minConfidence * 100)}%` })
  }

  const limits = { ...action.limits, ...rule?.limits }
  if (limits.perHour !== undefined && input.usage.lastHour >= limits.perHour) {
    caps.push({ code: "rate_limit_hour", message: `Hit the limit of ${limits.perHour} per hour` })
  }
  if (limits.perDay !== undefined && input.usage.lastDay >= limits.perDay) {
    caps.push({ code: "rate_limit_day", message: `Hit the limit of ${limits.perDay} per day` })
  }
  if (input.controls.killSwitch) {
    caps.push({ code: "kill_switch", message: "Autonomous actions are paused" })
  }

  let effective: Level = configured
  if (caps.length > 0 && effective > APPROVAL) effective = APPROVAL
  // Guardrail and other cap reasons are always reported, even when the level was already L2.
  reasons.push(...caps)

  let outcome: Outcome = effective === APPROVAL ? "approve" : "execute"
  const notify: PolicyDecision["notify"] = effective === 3 ? "undo" : effective === 4 ? "digest" : "none"

  // 4. Simulation: nothing real happens, we only log what would have.
  const simulate = rule?.simulate ?? input.controls.simulationMode
  if (simulate) {
    reasons.push({ code: "simulation", message: "Simulation mode: logged, not done" })
    const wouldHave = outcome as "execute" | "approve"
    outcome = "simulate"
    return finish({ ...base, outcome, effectiveLevel: effective, notify: "none", wouldHave, reasons })
  }

  return finish({ ...base, outcome, effectiveLevel: effective, notify: outcome === "execute" ? notify : "none", reasons })
}

function finish(d: Omit<PolicyDecision, "explanation">): PolicyDecision {
  return { ...d, explanation: explain(d) }
}

function explain(d: Omit<PolicyDecision, "explanation">): string {
  const decisive = d.reasons.filter((r) => r.code !== "policy_matched" && r.code !== "no_policy_default")
  const lead = {
    execute: d.effectiveLevel === 4 ? "Done automatically" : "Done, with undo",
    approve: "Needs your approval",
    suggest: "Suggested only",
    simulate: `Simulated (would have ${d.wouldHave === "approve" ? "asked for approval" : "run"})`,
    block: "Not allowed",
  }[d.outcome]
  const why = (decisive.length > 0 ? decisive : d.reasons).map((r) => r.message).join("; ")
  return `${lead}: ${why}`
}
