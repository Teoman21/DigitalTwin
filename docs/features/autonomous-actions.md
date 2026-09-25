# Feature: Autonomous Actions (with Authorization)

> Spec reference: `DIGITAL_TWIN.md` §3, §4.6, §7, §8 (Policy engine, Approval queue)
> Branch: `feature/autonomous-actions`

The twin doing things *for* me: replying, accepting, rescheduling, paying, booking, filling forms, and watching for triggers. Every action is safe, authorized, logged, and reversible where possible.

---

## 1. Goals

- Let the twin take real actions, with the autonomy level I choose per action type (L0–L4).
- Make approvals so easy (one tap) that L2 is painless.
- Make trust grow step by step: promote actions based on approval history.
- Guarantee the hard guardrails can **never** be bypassed.
- Full audit trail and undo.

This branch owns the **Policy Engine**, **Approval Queue**, **Audit Log**, **Kill Switch**, and the action executors. Other features register their actions here.

---

## 2. Scope

### MVP (Phase 2–3)
- Action registry (every tool declares type, scope, risk, reversibility).
- Policy engine with per-action autonomy levels.
- Approval queue (L2) with expiry.
- Audit log + undo for reversible actions.
- Kill switch.
- First actions: routine email replies, invite accept/decline, reschedule on conflict.

### Later
- Bill reminders → recurring bill pay (strict limits).
- Booking restaurants / appointments / travel (L2 by default).
- Form filling from the stored profile.
- Watchers: prices, packages, flights, job postings → trigger actions.
- Simulation (shadow) mode for any action type.
- Delegation contracts ("handle my apartment move this month").

---

## 3. User Stories

- *As me*, a "confirming our 3pm?" email gets answered automatically with "Confirmed, see you then!" and I get an undo toast.
- *As me*, a meeting invite from my manager during free hours is accepted automatically (L3), while invites from unknown senders wait in the approval queue.
- *As me*, the twin wants to book a table for 4 on Friday and I approve it from Telegram.
- *As me*, I hit the kill switch while traveling and nothing autonomous happens until I turn it back on.
- *As me*, after approving 20 "thank-you replies", the twin asks whether to handle them automatically from now on.

---

## 4. Architecture

```
            Agent (LLM) proposes a tool call
                          │
                          ▼
┌──────────────────────── Policy Engine ─────────────────────────┐
│ 1. Resolve action type + params                                │
│ 2. HARD GUARDRAILS (code, not prompt) ──▶ block / force L2      │
│ 3. Kill switch on? ──▶ downgrade to L1/L2                       │
│ 4. Trigger provenance: external content? ──▶ force L2           │
│ 5. Lookup policy(action_type, conditions) ──▶ level L0–L4       │
│ 6. Confidence < threshold? ──▶ bump to L2                       │
│ 7. Rate limits / spend limits                                  │
│ 8. Simulation mode? ──▶ log "would have done", don't execute    │
└──────────┬──────────────┬──────────────┬───────────────────────┘
           │ L0/L1        │ L2           │ L3/L4
           ▼              ▼              ▼
     Inform / suggest  Approval Queue   Executor ──▶ Audit Log ──▶ Notify (L3)
                          │  approve         │                 └─▶ Digest (L4)
                          └─────────────────▶│
                                        Undo handler
```

### Key design decisions
- **Guardrails live in code**, checked by a deterministic function. The LLM cannot talk its way around them.
- Every tool is wrapped: the LLM never calls provider APIs directly, only `executeAction(actionType, params, context)`.
- **Provenance tracking**: every action carries `trigger = {kind: 'user' | 'schedule' | 'external_content', ref}`. External content (email, web page, doc) can never trigger an action above L2.
- Approvals are **bound to the exact params** (hash). If anything changes after approval, it needs a new approval.
- Durable workflows (Vercel Workflow) for multi-step actions that wait for approval or for replies.

---

## 5. Action Registry

```ts
type ActionDefinition = {
  type: string;                    // 'email.send', 'calendar.respond', 'payment.pay_bill'
  description: string;
  requiredScopes: string[];
  risk: 'low' | 'medium' | 'high' | 'critical';
  reversible: boolean;
  undo?: (result) => Promise<void>;
  defaultLevel: 'L0' | 'L1' | 'L2' | 'L3' | 'L4';
  maxLevel: 'L2' | 'L3' | 'L4';    // hard cap (e.g. payments cap at L3 under threshold)
  guardrails: GuardrailCheck[];
  preview: (params) => ActionPreview;   // what the approval card shows
  execute: (params, ctx) => Promise<ActionResult>;
};
```

Initial actions:

| Action | Risk | Reversible | Default | Max |
|---|---|---|---|---|
| `email.reply_routine` | medium | undo window | L2 | L4 |
| `email.archive/label` | low | yes | L3 | L4 |
| `calendar.respond_invite` | medium | yes | L2 | L4 |
| `calendar.reschedule` | medium | yes | L2 | L3 |
| `booking.restaurant` | medium | partially (cancel) | L2 | L3 |
| `booking.travel` | high | often no | L2 | L2 |
| `payment.pay_bill` | high | no | L2 | L3 (≤ threshold, known payee) |
| `form.fill` | medium | no (if submitted) | L2 | L2 |
| `watch.create` | low | yes | L3 | L4 |

---

## 6. Hard Guardrails (never autonomous)

Implemented as code checks that return `block` or `force_approval`:
- Money/purchases above threshold → approval. New payee → approval. Always a daily spend cap.
- Permanent deletion → **blocked** (only archive/trash).
- Sharing personal/sensitive info with a contact not in the trusted list → approval.
- Legal/contractual commitments (detected by classifier + keywords: "agree", "sign", "terms", "contract") → approval.
- First message to a new contact as me → approval.
- More than N outgoing messages per hour → pause + notify.

---

## 7. Data Model

```sql
policies (
  id uuid, user_id uuid, action_type text,
  conditions jsonb,        -- {sender_in:'vip', time:'working_hours', amount_lte:50}
  level text, priority int, enabled bool, updated_at
)

approvals (
  id uuid pk, user_id uuid, action_id uuid,
  action_type text, params jsonb, params_hash text,
  preview jsonb, reasoning text, confidence real,
  expires_at timestamptz,
  decision text,           -- pending | approved | edited | denied | expired
  decided_at timestamptz, decided_via text   -- web | push | telegram | email
)

actions (                  -- audit log, append-only
  id uuid pk, user_id uuid, action_type text,
  level text, trigger jsonb, inputs jsonb, reasoning text,
  status text,             -- simulated | queued | executed | failed | undone | blocked
  result jsonb, undo_info jsonb, undo_deadline timestamptz,
  guardrail_hits jsonb, created_at, executed_at
)

kill_switch (user_id pk, active bool, activated_at, reason)
rate_limits (user_id, action_type, window, max_count)
watchers (id, user_id, kind, target, condition jsonb, action jsonb, last_checked_at, status)
```

The audit log is append-only (no UPDATE/DELETE from the app role, only new status rows or a separate status table).

---

## 8. Trust Promotion

- Track per action type: approvals without edits, edits, denials, and undos.
- Suggest promotion when: ≥ 20 decisions, ≥ 90% approved unchanged, 0 undos in the last 10.
- Suggest demotion automatically when: undo rate > 5% or a guardrail near-miss happens.
- Promotion is always my decision, never automatic.

---

## 9. UI/UX

- **Approvals Inbox**: cards with icon, one-line summary, preview/diff (email body, event change, amount), "Why?", confidence, expiry countdown. **Approve / Edit / Deny**. Swipe on mobile, `A` / `D` / `J` / `K` on desktop. Batch approve for similar items.
- **Activity Log**: timeline filterable by type/level/status, each row with reasoning, trigger, result, and **Undo** while available.
- **Autonomy Settings**: matrix of action type × level with plain-language descriptions ("L3: does it, then tells you, with undo"). Conditions editor ("only for VIP senders", "only under $30").
- **Kill switch**: always visible in the header. One tap, big and red when active.
- **Undo toast** after every L3 action: "Accepted 'Sync with Sam' · Undo".
- **Simulation mode banner**: "Shadow mode: 12 actions would have run today · Review".

---

## 10. Tech Notes

- Policy engine as a pure function `decide(action, context, policies) → Decision`, fully unit-tested, including adversarial cases.
- Workflow engine for approve-then-execute (wait-for-event on the approval id, with expiry timer).
- Idempotency keys on every executor call (never double-send or double-pay).
- Payments: start with **reminders only**. Real payments go through a provider with its own confirmation (e.g. bank bill-pay), and are never scraped.
- Bookings: prefer official APIs. Browser automation only in a sandbox, always at L2.
- Watchers run on cron and create actions through the same policy path.

---

## 11. Ideas

- Delegation contracts: time-bounded, goal-scoped autonomy ("apartment move, until Oct 31, budget $200").
- Confidence-based routing: low confidence → approval, even if the policy says L3.
- "Explain before execute" for high-risk actions: a plain summary plus the worst case.
- Weekly autonomy report: what ran, what was undone, suggested promotions/demotions.
- Two-person rule for money actions (me + a second confirmation factor).

---

## 12. Open Questions

- Spending threshold for L3 payments, if any at all?
- Default approval expiry: 2h, 24h, or per action?
- Should routine replies disclose they were sent by the assistant?
- Which booking providers have usable APIs for the MVP?

---

## 13. Metrics

- L2 approval rate without edits (target > 90% before promotion).
- Undo rate of autonomous actions (target < 2%).
- Guardrail blocks (should be rare, and each one reviewed).
- Median approval latency.
- Estimated hours saved by autonomous actions.

---

## 14. Tasks

- [ ] Action registry + `ActionDefinition` type
- [ ] Policy engine `decide()` + guardrail checks + tests
- [ ] Audit log table (append-only) + writer
- [ ] Approval queue (DB + workflow wait + expiry)
- [ ] Approvals Inbox UI + keyboard shortcuts
- [ ] Undo framework for reversible actions
- [ ] Kill switch (API + header UI)
- [ ] Rate limits
- [ ] Simulation / shadow mode
- [ ] Autonomy Settings UI + trust promotion suggestions
- [ ] First executors: routine reply, invite response, reschedule
- [ ] Watchers framework
