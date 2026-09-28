// Runs the real migrations on PGlite and checks the database-level rules.

import { eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { createTestDb, seedUser, type TestDb } from "../../../test/pglite"
import { actions, approvals, users } from "./schema"

let t: TestDb
let userId: string

/** Drizzle wraps driver errors; the Postgres message lives in `cause`. */
async function pgError(promise: PromiseLike<unknown>): Promise<string> {
  try {
    await promise
  } catch (err) {
    const e = err as Error & { cause?: Error }
    return `${e.message} ${e.cause?.message ?? ""}`
  }
  throw new Error("Expected the query to fail")
}

const baseAction = () => ({
  userId,
  actionType: "task.create",
  kind: "task" as const,
  levelApplied: 2,
  title: "Add task",
  summary: "Due Monday",
  params: { title: "Send slides" },
  paramsHash: "abc",
  reasoning: "Jordan asked for slides by Monday",
  triggerType: "email" as const,
})

beforeAll(async () => {
  t = await createTestDb()
  userId = (await seedUser(t.db)).id
})
afterAll(async () => t.close())

describe("migrations", () => {
  it("install the extensions", async () => {
    const { rows } = await t.client.query<{ extname: string }>("select extname from pg_extension order by extname")
    expect(rows.map((r) => r.extname)).toEqual(expect.arrayContaining(["citext", "vector"]))
  })

  it("emails are case-insensitive", async () => {
    const [found] = await t.db.select().from(users).where(eq(users.email, "teoman@example.com"))
    expect(found?.id).toBe(userId)
  })

  it("ids are uuid v7 from the app", async () => {
    const [row] = await t.db.insert(actions).values(baseAction()).returning()
    expect(row.id[14]).toBe("7")
  })
})

describe("check constraints", () => {
  it("reject unknown statuses", async () => {
    expect(
      await pgError(
        t.client.query(
          `insert into actions (user_id, action_type, kind, status, level_applied, title, summary, params, params_hash, reasoning, trigger_type)
           values ($1, 'x', 'task', 'yolo', 2, 't', 's', '{}', 'h', 'r', 'chat')`,
          [userId],
        ),
      ),
    ).toMatch(/actions_status_ck/)
  })

  it("reject levels outside 0–4", async () => {
    await expect(t.db.insert(actions).values({ ...baseAction(), levelApplied: 7 })).rejects.toThrow()
  })

  it("approvals must have decided_at exactly when decided", async () => {
    const [a] = await t.db.insert(actions).values(baseAction()).returning()
    await expect(
      t.db.insert(approvals).values({ userId, actionId: a.id, hookToken: "tok_bad", expiresAt: new Date(), decision: "approved" }),
    ).rejects.toThrow()
  })
})

describe("append-only audit log", () => {
  it("allows lifecycle updates", async () => {
    const [a] = await t.db.insert(actions).values(baseAction()).returning()
    const [u] = await t.db
      .update(actions)
      .set({ status: "done", result: { ok: true }, executedAt: new Date() })
      .where(eq(actions.id, a.id))
      .returning()
    expect(u.status).toBe("done")
  })

  it("blocks changing what was proposed", async () => {
    const [a] = await t.db.insert(actions).values(baseAction()).returning()
    expect(await pgError(t.db.update(actions).set({ params: { title: "tampered" } }).where(eq(actions.id, a.id)))).toMatch(
      /append-only/,
    )
    expect(await pgError(t.db.update(actions).set({ reasoning: "rewritten" }).where(eq(actions.id, a.id)))).toMatch(
      /append-only/,
    )
  })

  it("blocks deletes", async () => {
    const [a] = await t.db.insert(actions).values(baseAction()).returning()
    expect(await pgError(t.db.delete(actions).where(eq(actions.id, a.id)))).toMatch(/append-only/)
  })

  it("allows deletes only with the explicit opt-in, inside a transaction", async () => {
    const [a] = await t.db.insert(actions).values(baseAction()).returning()
    await t.db.transaction(async (tx) => {
      await tx.execute(sql`set local app.allow_audit_delete = 'on'`)
      await tx.delete(actions).where(eq(actions.id, a.id))
    })
    expect(await t.db.select().from(actions).where(eq(actions.id, a.id))).toHaveLength(0)

    // The opt-in doesn't leak out of the transaction.
    const [b] = await t.db.insert(actions).values(baseAction()).returning()
    expect(await pgError(t.db.delete(actions).where(eq(actions.id, b.id)))).toMatch(/append-only/)
  })
})
