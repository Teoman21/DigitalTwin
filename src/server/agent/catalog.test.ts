// Invariants every catalog entry must keep. Adding a new action type that
// breaks one of these is almost always a safety mistake.

import { describe, expect, it } from "vitest"
import { ACTION_CATALOG, ACTION_TYPES } from "./catalog"

const entries = Object.values(ACTION_CATALOG)

describe("action catalog", () => {
  it("keys match their type", () => {
    for (const [key, def] of Object.entries(ACTION_CATALOG)) expect(def.type).toBe(key)
    expect(new Set(ACTION_TYPES).size).toBe(ACTION_TYPES.length)
  })

  it("everything starts at L2 or below (spec §3)", () => {
    for (const def of entries) expect(def.defaultLevel, def.type).toBeLessThanOrEqual(2)
  })

  it("defaults never exceed the max level", () => {
    for (const def of entries) expect(def.defaultLevel, def.type).toBeLessThanOrEqual(def.maxLevel)
  })

  it("critical actions can never be fully autonomous", () => {
    for (const def of entries.filter((d) => d.risk === "critical")) expect(def.maxLevel, def.type).toBeLessThanOrEqual(3)
  })

  it("permanent deletes can never skip approval", () => {
    for (const def of entries.filter((d) => d.guardrails.includes("permanent_delete"))) {
      expect(def.maxLevel, def.type).toBe(2)
    }
  })

  it("reversible actions declare an undo window; irreversible ones don't", () => {
    for (const def of entries) {
      if (def.reversible) expect(def.undoWindowMinutes, def.type).toBeGreaterThan(0)
      else expect(def.undoWindowMinutes, def.type).toBeUndefined()
    }
  })

  it("actions that write as the user carry the first-contact guardrail", () => {
    for (const type of ["email.send", "event.create"] as const) {
      expect(ACTION_CATALOG[type].guardrails).toContain("first_contact_as_me")
    }
  })

  it("approvals always expire", () => {
    for (const def of entries) expect(def.approvalTtlHours, def.type).toBeGreaterThan(0)
  })
})
