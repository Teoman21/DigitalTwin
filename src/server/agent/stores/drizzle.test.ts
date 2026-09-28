// The same runtime flows as runtime.test.ts, against real Postgres (PGlite).

import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createFakeWorld } from "../../../../test/fixtures"
import { createTestDb, seedUser, type TestDb } from "../../../../test/pglite"
import { actions, policies, systemState, userProfile } from "@/server/db/schema"
import { AgentRuntime, createAgentRun } from "../runtime"
import { DrizzleAgentStore } from "./drizzle"

let t: TestDb
let userId: string
let store: DrizzleAgentStore
let world: ReturnType<typeof createFakeWorld>
let runtime: AgentRuntime

const meta = { reasoning: "You asked", confidence: 0.9 }
const chat = () => createAgentRun({ userId, trigger: { type: "chat", id: "conv_1" } })

beforeAll(async () => {
  t = await createTestDb()
  userId = (await seedUser(t.db)).id
  store = new DrizzleAgentStore(t.db)
  world = createFakeWorld()
  runtime = new AgentRuntime({ store, tools: world.tools })
})
afterAll(async () => t.close())

describe("DrizzleAgentStore", () => {
  it("reads controls from user_profile and system_state", async () => {
    expect(await store.getControls(userId)).toEqual({ killSwitch: false, simulationMode: false })
    await t.db.update(systemState).set({ killSwitch: true }).where(eq(systemState.userId, userId))
    expect((await store.getControls(userId)).killSwitch).toBe(true)
    await t.db.update(systemState).set({ killSwitch: false }).where(eq(systemState.userId, userId))
  })

  it("fails safe to simulation when the profile row is missing", async () => {
    expect(await store.getControls("0192f0a0-0000-7000-8000-00000000dead")).toEqual({
      killSwitch: false,
      simulationMode: true,
    })
  })

  it("propose → approval → approve → done, all persisted", async () => {
    const pending = await runtime.propose("email.send", { to: "lee@example.com", body: "See you Thursday" }, meta, chat())
    expect(pending.status).toBe("pending_approval")
    expect(await store.getApprovalByAction(pending.actionId)).toMatchObject({ id: pending.approvalId, decision: null })

    const done = await runtime.decide(pending.approvalId!, { decision: "approved", via: "web" })
    expect(done.status).toBe("done")
    const [row] = await t.db.select().from(actions).where(eq(actions.id, pending.actionId))
    expect(row.status).toBe("done")
    expect(row.result).toEqual({ messageId: "msg_1" })
  })

  it("edit creates a superseding child row (allowed by the append-only trigger)", async () => {
    const pending = await runtime.propose("email.send", { to: "lee@example.com", body: "v1" }, meta, chat())
    const out = await runtime.decide(pending.approvalId!, {
      decision: "approved",
      via: "web",
      editedParams: { to: "lee@example.com", body: "v2" },
    })
    const [original] = await t.db.select().from(actions).where(eq(actions.id, pending.actionId))
    const [child] = await t.db.select().from(actions).where(eq(actions.id, out.actionId))
    expect(original.status).toBe("superseded")
    expect(original.params).toMatchObject({ body: "v1" })
    expect(child.parentActionId).toBe(original.id)
    expect(child.params).toMatchObject({ body: "v2" })
  })

  it("the second concurrent decision loses", async () => {
    const pending = await runtime.propose("email.send", { to: "lee@example.com", body: "race" }, meta, chat())
    const results = await Promise.allSettled([
      runtime.decide(pending.approvalId!, { decision: "approved", via: "web" }),
      runtime.decide(pending.approvalId!, { decision: "denied", via: "telegram" }),
    ])
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1)
  })

  it("policies, rate counts, and undo work against Postgres", async () => {
    await t.db.insert(policies).values({ userId, actionType: "event.delete", level: 3, limits: { perHour: 1 } })
    const first = await runtime.propose("event.delete", { eventId: "evt_1" }, meta, chat())
    expect(first.status).toBe("done")
    expect(await store.countExecuted(userId, "event.delete", new Date(Date.now() - 3_600_000))).toBe(1)

    await runtime.undo(first.actionId, { userId })
    expect(world.events.has("evt_1")).toBe(true)
    const [row] = await t.db.select().from(actions).where(eq(actions.id, first.actionId))
    expect(row.status).toBe("undone")

    // Undone actions still count toward the limit: they did run.
    const second = await runtime.propose("event.delete", { eventId: "evt_1" }, meta, chat())
    expect(second.status).toBe("pending_approval")
  })

  it("global simulation from user_profile applies", async () => {
    await t.db.update(userProfile).set({ simulationMode: true }).where(eq(userProfile.userId, userId))
    const out = await runtime.propose("task.create", { title: "sim" }, meta, chat())
    expect(out.status).toBe("simulated")
    expect(world.tasks.size).toBe(0)
  })
})
