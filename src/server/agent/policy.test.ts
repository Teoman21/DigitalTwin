import { describe, expect, it } from "vitest"
import { ACTION_CATALOG, type Level } from "./catalog"
import { evaluatePolicy, matchesConditions, resolvePolicy, type EvaluateInput, type PolicyRule } from "./policy"

const rule = (level: Level, extra: Partial<PolicyRule> = {}): PolicyRule => ({
  id: `rule_${level}_${Object.keys(extra.conditions ?? {}).join("_")}`,
  level,
  conditions: {},
  limits: {},
  simulate: null,
  enabled: true,
  ...extra,
})

const input = (overrides: Partial<EvaluateInput> = {}): EvaluateInput => ({
  action: ACTION_CATALOG["task.create"],
  policies: [],
  tainted: false,
  controls: { killSwitch: false, simulationMode: false },
  usage: { lastHour: 0, lastDay: 0 },
  ...overrides,
})

const codes = (d: ReturnType<typeof evaluatePolicy>) => d.reasons.map((r) => r.code)

describe("levels", () => {
  it("uses the catalog default (L2 → approve) when there is no policy", () => {
    const d = evaluatePolicy(input())
    expect(d.outcome).toBe("approve")
    expect(d.effectiveLevel).toBe(2)
    expect(d.policyId).toBeNull()
    expect(codes(d)).toContain("no_policy_default")
  })

  it("L0 blocks: observe only", () => {
    const d = evaluatePolicy(input({ policies: [rule(0)] }))
    expect(d.outcome).toBe("block")
    expect(codes(d)).toContain("observe_only")
  })

  it("L1 only suggests", () => {
    expect(evaluatePolicy(input({ policies: [rule(1)] })).outcome).toBe("suggest")
  })

  it("L3 executes with an undo toast", () => {
    const d = evaluatePolicy(input({ policies: [rule(3)] }))
    expect(d.outcome).toBe("execute")
    expect(d.notify).toBe("undo")
  })

  it("L4 executes silently into the digest", () => {
    const d = evaluatePolicy(input({ policies: [rule(4)] }))
    expect(d.outcome).toBe("execute")
    expect(d.notify).toBe("digest")
  })

  it("clamps a policy above the action's maxLevel", () => {
    const d = evaluatePolicy(input({ action: ACTION_CATALOG["memory.delete"], policies: [rule(4)] }))
    expect(d.configuredLevel).toBe(2)
    expect(d.outcome).toBe("approve")
    expect(codes(d)).toContain("level_clamped")
  })

  it("a disabled rule blocks the action", () => {
    const d = evaluatePolicy(input({ policies: [rule(4, { enabled: false })] }))
    expect(d.outcome).toBe("block")
    expect(codes(d)).toContain("policy_disabled")
  })
})

describe("policy resolution", () => {
  it("prefers the most specific matching rule", () => {
    const general = rule(2)
    const specific = rule(4, { conditions: { from_domain: "northeastern.edu" } })
    expect(resolvePolicy([general, specific], { from_domain: "northeastern.edu" })).toBe(specific)
    expect(resolvePolicy([general, specific], { from_domain: "gmail.com" })).toBe(general)
  })

  it("a rule with conditions never matches a missing field", () => {
    expect(matchesConditions({ from_domain: "x.com" }, {})).toBe(false)
  })

  it("array conditions mean any-of", () => {
    expect(matchesConditions({ calendar: ["work", "school"] }, { calendar: "school" })).toBe(true)
    expect(matchesConditions({ calendar: ["work", "school"] }, { calendar: "personal" })).toBe(false)
  })

  it("falls back to the default when no rule matches", () => {
    const d = evaluatePolicy(input({ policies: [rule(4, { conditions: { from_domain: "x.com" } })] }))
    expect(d.policyId).toBeNull()
    expect(d.effectiveLevel).toBe(2)
  })
})

describe("hard guardrails", () => {
  const send = ACTION_CATALOG["email.send"]

  it("first contact as me always needs approval, even at L4", () => {
    const d = evaluatePolicy(input({ action: send, policies: [rule(4)], facts: { firstContact: true } }))
    expect(d.outcome).toBe("approve")
    expect(d.configuredLevel).toBe(4)
    expect(d.effectiveLevel).toBe(2)
    expect(codes(d)).toContain("guardrail:first_contact_as_me")
  })

  it("legal commitments always need approval", () => {
    const d = evaluatePolicy(input({ action: send, policies: [rule(4)], facts: { legalCommitment: true } }))
    expect(d.outcome).toBe("approve")
  })

  it("sensitive data only trips the guardrail for new recipients", () => {
    const known = evaluatePolicy(input({ action: send, policies: [rule(3)], facts: { sharesSensitiveData: true } }))
    expect(known.outcome).toBe("execute")
    const stranger = evaluatePolicy(
      input({ action: send, policies: [rule(3)], facts: { sharesSensitiveData: true, recipientIsNew: true } }),
    )
    expect(stranger.outcome).toBe("approve")
  })

  it("payments above the threshold need approval; unknown amounts count as above", () => {
    const pay = ACTION_CATALOG["payment.pay"]
    const settings = { moneyThresholdUsd: 20 }
    expect(evaluatePolicy(input({ action: pay, policies: [rule(3)], facts: { amountUsd: 15 }, settings })).outcome).toBe("execute")
    expect(evaluatePolicy(input({ action: pay, policies: [rule(3)], facts: { amountUsd: 25 }, settings })).outcome).toBe("approve")
    expect(evaluatePolicy(input({ action: pay, policies: [rule(3)], settings })).outcome).toBe("approve")
  })

  it("guardrails are reported even when the level is already L2", () => {
    const d = evaluatePolicy(input({ action: send, facts: { firstContact: true } }))
    expect(d.outcome).toBe("approve")
    expect(codes(d)).toContain("guardrail:first_contact_as_me")
  })

  it("guardrails can't unlock anything: L0 stays blocked", () => {
    const d = evaluatePolicy(input({ action: send, policies: [rule(0)], facts: { firstContact: true } }))
    expect(d.outcome).toBe("block")
  })
})

describe("prompt-injection defense (taint)", () => {
  it("tainted + high-risk needs approval even at L4", () => {
    const d = evaluatePolicy(input({ action: ACTION_CATALOG["email.send"], policies: [rule(4)], tainted: true }))
    expect(d.outcome).toBe("approve")
    expect(codes(d)).toContain("tainted_high_risk")
  })

  it("tainted + low-risk may still run (archiving newsletters is triggered by email by definition)", () => {
    const d = evaluatePolicy(input({ action: ACTION_CATALOG["email.archive"], policies: [rule(4)], tainted: true }))
    expect(d.outcome).toBe("execute")
  })
})

describe("confidence, rate limits, kill switch", () => {
  it("low confidence moves the action to approval", () => {
    const d = evaluatePolicy(input({ policies: [rule(4)], confidence: 0.5 }))
    expect(d.outcome).toBe("approve")
    expect(codes(d)).toContain("low_confidence")
  })

  it("confidence at the threshold passes", () => {
    expect(evaluatePolicy(input({ policies: [rule(4)], confidence: 0.75 })).outcome).toBe("execute")
  })

  it("hourly limit from the catalog moves to approval", () => {
    const d = evaluatePolicy(
      input({ action: ACTION_CATALOG["email.send"], policies: [rule(4)], usage: { lastHour: 10, lastDay: 10 } }),
    )
    expect(d.outcome).toBe("approve")
    expect(codes(d)).toContain("rate_limit_hour")
  })

  it("a rule's own limit overrides the catalog default", () => {
    const d = evaluatePolicy(
      input({
        action: ACTION_CATALOG["email.send"],
        policies: [rule(4, { limits: { perHour: 2 } })],
        usage: { lastHour: 2, lastDay: 2 },
      }),
    )
    expect(codes(d)).toContain("rate_limit_hour")
  })

  it("daily limit applies too", () => {
    const d = evaluatePolicy(
      input({ action: ACTION_CATALOG["email.send"], policies: [rule(4)], usage: { lastHour: 0, lastDay: 50 } }),
    )
    expect(codes(d)).toContain("rate_limit_day")
  })

  it("the kill switch stops every autonomous action", () => {
    const d = evaluatePolicy(input({ policies: [rule(4)], controls: { killSwitch: true, simulationMode: false } }))
    expect(d.outcome).toBe("approve")
    expect(codes(d)).toContain("kill_switch")
  })

  it("the kill switch still lets suggestions through", () => {
    const d = evaluatePolicy(input({ policies: [rule(1)], controls: { killSwitch: true, simulationMode: false } }))
    expect(d.outcome).toBe("suggest")
  })
})

describe("simulation mode", () => {
  it("global simulation turns execution into a simulated log entry", () => {
    const d = evaluatePolicy(input({ policies: [rule(4)], controls: { killSwitch: false, simulationMode: true } }))
    expect(d.outcome).toBe("simulate")
    expect(d.wouldHave).toBe("execute")
    expect(d.notify).toBe("none")
  })

  it("simulation also covers approvals, so nothing real can happen", () => {
    const d = evaluatePolicy(input({ controls: { killSwitch: false, simulationMode: true } }))
    expect(d.outcome).toBe("simulate")
    expect(d.wouldHave).toBe("approve")
  })

  it("a rule can go live while global simulation stays on", () => {
    const d = evaluatePolicy(
      input({ policies: [rule(4, { simulate: false })], controls: { killSwitch: false, simulationMode: true } }),
    )
    expect(d.outcome).toBe("execute")
  })

  it("a rule can stay simulated while everything else is live", () => {
    expect(evaluatePolicy(input({ policies: [rule(4, { simulate: true })] })).outcome).toBe("simulate")
  })

  it("simulation does not turn a block into anything else", () => {
    const d = evaluatePolicy(input({ policies: [rule(0)], controls: { killSwitch: false, simulationMode: true } }))
    expect(d.outcome).toBe("block")
  })
})

describe("explanations", () => {
  it("explains the deciding reasons in plain language", () => {
    const d = evaluatePolicy(
      input({ action: ACTION_CATALOG["email.send"], policies: [rule(4)], tainted: true, facts: { firstContact: true } }),
    )
    expect(d.explanation).toMatch(/^Needs your approval: /)
    expect(d.explanation).toContain("first time")
    expect(d.explanation).toContain("outside content")
  })
})
