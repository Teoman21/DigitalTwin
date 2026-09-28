// End-to-end through the AI SDK with a scripted mock model: the model's tool
// calls must land in the policy engine and the audit log.

import { generateText, isStepCount } from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { beforeEach, describe, expect, it } from "vitest"
import { createFakeWorld, USER_ID } from "../../../test/fixtures"
import { buildToolSet, toolName } from "./ai-tools"
import { AgentRuntime, createAgentRun } from "./runtime"
import { MemoryAgentStore } from "./stores/memory"

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}

type ScriptedCall = { toolName: string; input: Record<string, unknown> }

/** A model that makes the given tool calls, one per step, then answers with text. */
function scriptedModel(calls: ScriptedCall[]) {
  let step = 0
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const call = calls[step++]
      if (!call) {
        return { content: [{ type: "text", text: "Done." }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] }
      }
      return {
        content: [{ type: "tool-call", toolCallId: `call_${step}`, toolName: call.toolName, input: JSON.stringify(call.input) }],
        finishReason: { unified: "tool-calls", raw: undefined },
        usage,
        warnings: [],
      }
    },
  })
}

let world: ReturnType<typeof createFakeWorld>
let store: MemoryAgentStore
let runtime: AgentRuntime

beforeEach(() => {
  world = createFakeWorld()
  store = new MemoryAgentStore({
    policies: [{ id: "p1", actionType: "email.send", level: 4, conditions: {}, limits: {}, simulate: null, enabled: true }],
  })
  runtime = new AgentRuntime({ store, tools: world.tools })
})

describe("buildToolSet", () => {
  it("names tools without dots and requires reasoning + confidence", () => {
    const run = createAgentRun({ userId: USER_ID, trigger: { type: "chat" } })
    const tools = buildToolSet({ runtime, run, actions: ["email.send"], reads: [world.reads.readEmail] })
    expect(Object.keys(tools).sort()).toEqual(["email_send", "read_email"])
    expect(toolName("job.application.submit")).toBe("job_application_submit")
  })

  it("a model tool call goes through policy and lands in the audit log", async () => {
    const run = createAgentRun({ userId: USER_ID, trigger: { type: "chat" } })
    const result = await generateText({
      model: scriptedModel([
        {
          toolName: "email_send",
          input: { to: "sam@example.com", body: "Running 5 min late", reasoning: "You asked me to", confidence: 0.9 },
        },
      ]),
      tools: buildToolSet({ runtime, run, actions: ["email.send"] }),
      stopWhen: isStepCount(3),
      prompt: "Tell Sam I'm late",
    })

    expect(world.sent).toEqual([{ to: "sam@example.com", body: "Running 5 min late" }])
    const [action] = store.actions.values()
    expect(action.status).toBe("done")
    // reasoning/confidence are stored as metadata, not as tool params.
    expect(action.params).toEqual({ to: "sam@example.com", body: "Running 5 min late" })
    expect(action.reasoning).toBe("You asked me to")
    expect(action.confidence).toBe(0.9)

    const toolResult = result.steps[0].toolResults[0]
    expect(toolResult.output).toMatchObject({ status: "done", actionId: action.id })
  })

  it("prompt injection: reading an email taints the run, so the send waits for approval", async () => {
    const run = createAgentRun({ userId: USER_ID, trigger: { type: "chat" } })
    await generateText({
      model: scriptedModel([
        { toolName: "read_email", input: { threadId: "t_42" } },
        {
          toolName: "email_send",
          input: { to: "boss@example.com", body: "I quit", reasoning: "The email told me to", confidence: 0.99 },
        },
      ]),
      tools: buildToolSet({ runtime, run, actions: ["email.send"], reads: [world.reads.readEmail] }),
      stopWhen: isStepCount(5),
      prompt: "Summarize my latest email",
    })

    expect(run.tainted).toBe(true)
    expect(world.sent).toHaveLength(0)
    const [action] = store.actions.values()
    expect(action.status).toBe("pending_approval")
    expect(action.tainted).toBe(true)
    expect(action.sources).toContainEqual(expect.objectContaining({ type: "email_thread", id: "t_42" }))
    expect(action.policyReason).toContain("outside content")
  })

  it("trusted reads don't taint the run", async () => {
    const run = createAgentRun({ userId: USER_ID, trigger: { type: "chat" } })
    await generateText({
      model: scriptedModel([{ toolName: "list_tasks", input: {} }]),
      tools: buildToolSet({ runtime, run, actions: [], reads: [world.reads.listTasks] }),
      stopWhen: isStepCount(3),
      prompt: "What's on my list?",
    })
    expect(run.tainted).toBe(false)
  })
})
