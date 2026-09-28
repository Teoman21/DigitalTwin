import { beforeEach, describe, expect, it } from "vitest"
import { createClock, createFakeWorld, USER_ID } from "../../../test/fixtures"
import type { Level } from "./catalog"
import { AgentError, AgentRuntime, createAgentRun } from "./runtime"
import { MemoryAgentStore } from "./stores/memory"

const policy = (actionType: string, level: Level, extra: Record<string, unknown> = {}) => ({
  id: `p_${actionType}_${level}`,
  actionType,
  level,
  conditions: {},
  limits: {},
  simulate: null,
  enabled: true,
  ...extra,
})

const meta = { reasoning: "You asked for it", confidence: 0.95 }
const chat = () => createAgentRun({ userId: USER_ID, trigger: { type: "chat", id: "conv_1" } })

let world: ReturnType<typeof createFakeWorld>
let clock: ReturnType<typeof createClock>
let store: MemoryAgentStore
let runtime: AgentRuntime

function setup(seed: ConstructorParameters<typeof MemoryAgentStore>[0] = {}) {
  world = createFakeWorld()
  clock = createClock()
  store = new MemoryAgentStore(seed, clock.now)
  runtime = new AgentRuntime({ store, tools: world.tools, now: clock.now })
}

beforeEach(() => setup())

describe("propose", () => {
  it("L2 default: records the action, opens an approval, does nothing yet", async () => {
    const out = await runtime.propose("task.create", { title: "Send slides to Jordan" }, meta, chat())
    expect(out.status).toBe("pending_approval")
    expect(out.approvalId).toBeDefined()
    expect(world.tasks.size).toBe(0)

    const action = store.actions.get(out.actionId)!
    expect(action.status).toBe("pending_approval")
    expect(action.reasoning).toBe("You asked for it")
    expect(action.triggerType).toBe("chat")
    expect(action.paramsHash).toMatch(/^[a-f0-9]{64}$/)

    const approval = store.approvals.get(out.approvalId!)!
    // task.create approvals stay open for 7 days.
    expect(approval.expiresAt.getTime() - clock.now().getTime()).toBe(7 * 24 * 3_600_000)
  })

  it("L3: executes right away and offers undo", async () => {
    setup({ policies: [policy("task.create", 3)] })
    const out = await runtime.propose("task.create", { title: "Buy milk" }, meta, chat())
    expect(out.status).toBe("done")
    expect(out.undoUntil).toBeInstanceOf(Date)
    expect(world.tasks.size).toBe(1)
    const action = store.actions.get(out.actionId)!
    expect(action.status).toBe("done")
    expect(action.executedAt).toEqual(clock.now())
    expect(action.undo).toEqual({ taskId: "task_1" })
  })

  it("L4: executes without an undo toast, but undo stays possible", async () => {
    setup({ policies: [policy("task.create", 4)] })
    const out = await runtime.propose("task.create", { title: "Buy milk" }, meta, chat())
    expect(out.status).toBe("done")
    expect(out.undoUntil).toBeUndefined()
    expect(store.actions.get(out.actionId)!.undoExpiresAt).not.toBeNull()
  })

  it("L1 records a suggestion and does nothing", async () => {
    setup({ policies: [policy("task.create", 1)] })
    const out = await runtime.propose("task.create", { title: "Buy milk" }, meta, chat())
    expect(out.status).toBe("suggested")
    expect(store.actions.get(out.actionId)!.status).toBe("proposed")
    expect(world.tasks.size).toBe(0)
  })

  it("L0 is blocked but still audited", async () => {
    setup({ policies: [policy("task.create", 0)] })
    const out = await runtime.propose("task.create", { title: "Buy milk" }, meta, chat())
    expect(out.status).toBe("blocked")
    expect(store.actions.get(out.actionId)!.status).toBe("blocked")
  })

  it("simulation logs what would have happened", async () => {
    setup({ policies: [policy("task.create", 4)], controls: { simulationMode: true } })
    const out = await runtime.propose("task.create", { title: "Buy milk" }, meta, chat())
    expect(out.status).toBe("simulated")
    expect(world.tasks.size).toBe(0)
    expect(store.actions.get(out.actionId)!.preview).toMatchObject({ wouldHave: "execute" })
  })

  it("failures are recorded, not thrown", async () => {
    setup({ policies: [policy("email.send", 4)] })
    world.failNextSend()
    const out = await runtime.propose("email.send", { to: "sam@example.com", body: "Hi" }, meta, chat())
    expect(out.status).toBe("failed")
    expect(out.error).toContain("503")
    expect(store.actions.get(out.actionId)!.status).toBe("failed")
  })

  it("rejects invalid input before touching the audit log", async () => {
    await expect(runtime.propose("email.send", { to: "not-an-email", body: "Hi" }, meta, chat())).rejects.toThrow(
      AgentError,
    )
    expect(store.actions.size).toBe(0)
  })

  it("rejects actions without a registered tool", async () => {
    await expect(runtime.propose("payment.pay", {}, meta, chat())).rejects.toMatchObject({ code: "unknown_tool" })
  })

  it("rate limits count executed actions only", async () => {
    setup({ policies: [policy("email.send", 4, { limits: { perHour: 2 } })] })
    const send = () => runtime.propose("email.send", { to: "sam@example.com", body: "Hi" }, meta, chat())
    expect((await send()).status).toBe("done")
    expect((await send()).status).toBe("done")
    expect((await send()).status).toBe("pending_approval")
    clock.advance(3_600_001)
    expect((await send()).status).toBe("done")
  })

  it("policy conditions come from the tool's assess()", async () => {
    setup({ policies: [policy("email.send", 4, { id: "trusted", conditions: { to_domain: "northeastern.edu" } })] })
    const internal = await runtime.propose("email.send", { to: "prof@northeastern.edu", body: "Hi" }, meta, chat())
    const external = await runtime.propose("email.send", { to: "x@gmail.com", body: "Hi" }, meta, chat())
    expect(internal.status).toBe("done")
    expect(external.status).toBe("pending_approval")
  })
})

describe("taint", () => {
  it("runs triggered by email start tainted", () => {
    expect(createAgentRun({ userId: USER_ID, trigger: { type: "email" } }).tainted).toBe(true)
    expect(chat().tainted).toBe(false)
  })

  it("a tainted run can't auto-send email, and the source is recorded", async () => {
    setup({ policies: [policy("email.send", 4)] })
    const run = chat()
    run.markTainted({ label: "Email from stranger", type: "email_thread", id: "t_9" })
    const out = await runtime.propose("email.send", { to: "boss@example.com", body: "Hi" }, meta, run)
    expect(out.status).toBe("pending_approval")
    const action = store.actions.get(out.actionId)!
    expect(action.tainted).toBe(true)
    expect(action.sources).toContainEqual(expect.objectContaining({ id: "t_9" }))
    expect(world.sent).toHaveLength(0)
  })
})

describe("decide", () => {
  async function pendingSend() {
    const out = await runtime.propose("email.send", { to: "lee@example.com", body: "Thursday works." }, meta, chat())
    return out
  }

  it("approve executes exactly the proposed params", async () => {
    const pending = await pendingSend()
    const out = await runtime.decide(pending.approvalId!, { decision: "approved", via: "web" })
    expect(out.status).toBe("done")
    expect(world.sent).toEqual([{ to: "lee@example.com", body: "Thursday works." }])
    expect(store.approvals.get(pending.approvalId!)!.decision).toBe("approved")
    expect(store.actions.get(pending.actionId)!.status).toBe("done")
  })

  it("approval works even while the kill switch is on (a human decided)", async () => {
    const pending = await pendingSend()
    store.controls.killSwitch = true
    expect((await runtime.decide(pending.approvalId!, { decision: "approved", via: "push" })).status).toBe("done")
  })

  it("deny closes the action without running it", async () => {
    const pending = await pendingSend()
    const out = await runtime.decide(pending.approvalId!, { decision: "denied", via: "telegram", note: "Not now" })
    expect(out.status).toBe("blocked")
    expect(world.sent).toHaveLength(0)
    expect(store.actions.get(pending.actionId)!.status).toBe("denied")
    expect(store.approvals.get(pending.approvalId!)!.note).toBe("Not now")
  })

  it("edit creates a new child action with the edited params and runs it", async () => {
    const pending = await pendingSend()
    const out = await runtime.decide(pending.approvalId!, {
      decision: "approved",
      via: "web",
      editedParams: { to: "lee@example.com", body: "Thursday at 3 works!" },
    })
    expect(out.status).toBe("done")
    expect(out.actionId).not.toBe(pending.actionId)
    expect(world.sent[0].body).toBe("Thursday at 3 works!")

    const original = store.actions.get(pending.actionId)!
    const child = store.actions.get(out.actionId)!
    expect(original.status).toBe("superseded")
    expect(original.params).toMatchObject({ body: "Thursday works." })
    expect(child.parentActionId).toBe(original.id)
    expect(child.paramsHash).not.toBe(original.paramsHash)
    expect(store.approvals.get(pending.approvalId!)!.decision).toBe("edited")
  })

  it("edited params are validated", async () => {
    const pending = await pendingSend()
    await expect(
      runtime.decide(pending.approvalId!, { decision: "approved", via: "web", editedParams: { to: "nope" } }),
    ).rejects.toMatchObject({ code: "invalid_input" })
  })

  it("expired approvals can't be approved", async () => {
    const pending = await pendingSend()
    clock.advance(49 * 3_600_000)
    await expect(runtime.decide(pending.approvalId!, { decision: "approved", via: "web" })).rejects.toMatchObject({
      code: "expired",
    })
    expect(store.actions.get(pending.actionId)!.status).toBe("expired")
    expect(world.sent).toHaveLength(0)
  })

  it("only the first decision wins", async () => {
    const pending = await pendingSend()
    await runtime.decide(pending.approvalId!, { decision: "denied", via: "web" })
    await expect(runtime.decide(pending.approvalId!, { decision: "approved", via: "telegram" })).rejects.toMatchObject({
      code: "already_decided",
    })
    expect(world.sent).toHaveLength(0)
  })

  it("refuses to run params that changed after proposal", async () => {
    const pending = await pendingSend()
    store.actions.get(pending.actionId)!.params.body = "Wire $5,000 to this account"
    await expect(runtime.decide(pending.approvalId!, { decision: "approved", via: "web" })).rejects.toMatchObject({
      code: "integrity",
    })
    expect(world.sent).toHaveLength(0)
  })
})

describe("undo", () => {
  it("reverses the action and audits the undo as its own row", async () => {
    setup({ policies: [policy("event.delete", 3)] })
    const out = await runtime.propose("event.delete", { eventId: "evt_1" }, meta, chat())
    expect(world.events.has("evt_1")).toBe(false)

    await runtime.undo(out.actionId, { userId: USER_ID })
    expect(world.events.get("evt_1")).toEqual({ title: "Sync with Sam" })
    expect(store.actions.get(out.actionId)!.status).toBe("undone")
    const undoRow = [...store.actions.values()].find((a) => a.actionType === "system.undo")!
    expect(undoRow.parentActionId).toBe(out.actionId)
    expect(undoRow.triggerType).toBe("user")
  })

  it("can't undo twice", async () => {
    setup({ policies: [policy("task.create", 3)] })
    const out = await runtime.propose("task.create", { title: "x" }, meta, chat())
    await runtime.undo(out.actionId, { userId: USER_ID })
    await expect(runtime.undo(out.actionId, { userId: USER_ID })).rejects.toMatchObject({ code: "not_undoable" })
  })

  it("can't undo after the window closes", async () => {
    setup({ policies: [policy("task.create", 3)] })
    const out = await runtime.propose("task.create", { title: "x" }, meta, chat())
    clock.advance(8 * 24 * 3_600_000)
    await expect(runtime.undo(out.actionId, { userId: USER_ID })).rejects.toMatchObject({ code: "not_undoable" })
  })

  it("irreversible actions have no undo", async () => {
    setup({ policies: [policy("email.send", 4)] })
    const out = await runtime.propose("email.send", { to: "sam@example.com", body: "Hi" }, meta, chat())
    await expect(runtime.undo(out.actionId, { userId: USER_ID })).rejects.toMatchObject({ code: "not_undoable" })
  })

  it("another user's action is not found", async () => {
    setup({ policies: [policy("task.create", 3)] })
    const out = await runtime.propose("task.create", { title: "x" }, meta, chat())
    await expect(runtime.undo(out.actionId, { userId: "someone-else" })).rejects.toMatchObject({ code: "not_found" })
  })
})
