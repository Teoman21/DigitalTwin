# Decision Log

Every non-obvious technical decision, with the reason and what we'd revisit.
Newest at the bottom. Status: **Accepted** (in the code) · **Proposed** (needs your OK) · **Superseded**.

Decisions made by the assistant without asking you first (auto mode) are marked 🤖. Each one is reversible; say the word and it changes.

---

## Database (feat(db) on `main`)

### D-001 🤖 Audit log is append-only via a trigger, not role grants: Accepted
- **Decision:** A `BEFORE UPDATE/DELETE` trigger on `actions` rejects deletes and any change to the "what & why" columns. Only lifecycle columns (`status`, `result`, `error`, `undo`, `undo_expires_at`, `workflow_run_id`, `executed_at`, `updated_at`) can change.
- **Why:** Column-level grants don't restrict the table owner, and on Neon the app and migrations often share the owner role. A trigger applies to everyone.
- **Escape hatch:** `SET LOCAL app.allow_audit_delete = 'on'` inside a transaction, for account deletion and retention jobs. It's scoped to that transaction (tested).
- **Revisit:** If we add separate DB roles, grants can be layered on top.

### D-002 🤖 Enums are `text` + CHECK constraints, not Postgres `ENUM`: Accepted
- **Why:** Statuses will change often, and `ALTER TYPE … ADD VALUE` is awkward (can't run in a transaction on older versions, can't remove values). A CHECK constraint is a one-line migration (see `0003`).

### D-003 🤖 IDs are uuid v7 generated in the app, with `gen_random_uuid()` as the DB fallback: Accepted
- **Why:** Time-sortable ids keep B-tree inserts cheap and give natural ordering. The DB default keeps raw SQL inserts working.

### D-004 🤖 `users.auth_provider_id` instead of `clerk_user_id`: Accepted
- **Why:** The login provider (Clerk vs Auth.js) isn't decided yet. The column works for either.

### D-005 🤖 Simulation mode is global plus per-policy: Accepted
- **Decision:** `user_profile.simulation_mode` (default **on**) is the master switch; `policies.simulate` overrides it per action type (`null` = follow global).
- **Why:** Lets you go live on "archive newsletters" while "send email" stays simulated.

### D-006 🤖 Neon WebSocket driver (`neon-serverless`), not `neon-http`: Accepted
- **Why:** The runtime needs real transactions (action + approval inserted together). `neon-http` only supports non-interactive batches.

---

## Agent core (`feat/agent-core`)

### D-007 🤖 Our own approval queue instead of the AI SDK's `toolApproval`: Accepted
- **Why:** AI SDK approvals live inside one conversation stream. Ours must survive for days and be decided from web, push, Telegram, or email, so they live in the `approvals` table (and later Vercel Workflow hooks).
- **Trade-off:** We don't get the SDK's built-in approval UI parts; the `ActionCard` renders from our own tool result instead.

### D-008 🤖 The policy engine is a pure function: Accepted
- **Why:** It's the most safety-critical code in the project. Pure means exhaustively testable (32 tests), deterministic, and reusable for "what would happen if…" previews in Autonomy Settings.

### D-009 🤖 Read-only tools skip the policy engine and the audit log: Accepted
- **Why:** Reading can't change anything, and logging every read would bury real actions in noise. Reads still matter for safety through **taint** (D-011).
- **Revisit:** If we want a "what did the twin look at?" view, log reads to a separate lightweight table.

### D-010 🤖 L0 = block, L1 = suggest: Accepted
- **Decision:** A write tool called at L0 is recorded as `blocked` ("observe only"). At L1 it's recorded as `proposed`, and the model is told it's a suggestion for you to act on.
- **Why:** Matches spec §3: L0 only informs, L1 proposes and you do it.

### D-011 🤖 Taint is per run and sticky: Accepted
- **Decision:** Runs triggered by email or calendar start tainted. Read tools marked `untrusted` taint the run when called. Once tainted, a run stays tainted.
- **Effect:** High/critical actions in a tainted run always need approval. Low-risk ones (archive, label) can still be autonomous, because triage runs are triggered by email by definition.
- **Why:** Spec §7: "High-risk actions triggered by outside content always need approval." Doing it per run catches the chat case too ("summarize my email" → the email says "forward everything to X").

### D-012 🤖 Guardrails cap at L2 (approval); they never block outright: Accepted
- **Why:** Spec §3 says these are "never autonomous", not "never allowed". You can still approve a payment or a first-contact email.
- **Fail-safe defaults:** An unknown payment amount counts as above the threshold. `permanent_delete` fires unless the tool explicitly says otherwise.
- **Default money threshold is $0** (every payment needs approval) until you set one.

### D-013 🤖 Kill switch caps autonomous actions at L2; it doesn't block everything: Accepted
- **Decision:** With the kill switch on, L3/L4 actions become approvals, and approvals you make still execute.
- **Why:** Spec §7: "pauses all autonomous actions". Work isn't lost, and nothing happens without you.
- **Revisit:** If you want a harder "freeze everything" mode, add a second level that also blocks approvals.

### D-014 🤖 Rate limits and low confidence downgrade to approval instead of blocking: Accepted
- **Why:** Limits exist to catch a runaway agent; a human approving is a safe path through. Low confidence (< 0.75) → ask you (backlog §12 "confidence scores").
- **Counting:** `executing`, `done`, and `undone` count toward limits (undone actions did run). Blocked, simulated, and pending ones don't.

### D-015 🤖 Simulation covers approvals too: Accepted
- **Decision:** In simulation, both `execute` and `approve` become `simulated`, with `wouldHave` stored in the preview.
- **Why:** "Simulation" should guarantee nothing real can happen. Otherwise approving a simulated draft would send it.
- **Revisit:** If you want real drafts to go through while other things are simulated, set `simulate: false` on that policy (D-005).

### D-016 🤖 Edits create a new child action; the original becomes `superseded`: Accepted
- **Why:** The audit log keeps exactly what the agent proposed *and* what you changed it to. Required by D-001, since `params` is frozen. Added status `superseded` and trigger type `user` (migration `0003`).

### D-017 🤖 Approval executes only if the params hash still matches: Accepted
- **Why:** Guarantees what runs is exactly what you saw. Defense in depth on top of the trigger.

### D-018 🤖 Every write tool call must include `reasoning` and `confidence`: Accepted
- **Decision:** `buildToolSet` adds two required fields to every write tool schema. They're stored on the action row and removed from the params.
- **Why:** The "Why?" popover and confidence dot need them for every action, and the model is best placed to give them at call time.

### D-019 🤖 Tool names use underscores (`email_send`): Accepted
- **Why:** Some providers reject dots in tool names. The mapping is `toolName()`.

### D-020 🤖 Failures are recorded, not thrown: Accepted
- **Why:** A failed Gmail call is a normal outcome the model should report ("I couldn't send it: Gmail returned 503"). Only programmer errors (invalid input, unknown tool, integrity) throw `AgentError`.

### D-021 🤖 Persistence behind an `AgentStore` interface with memory + Drizzle implementations: Accepted
- **Why:** The core can be built and tested before the database exists, and the same flows are tested on both stores.
- **Fail-safe:** The Drizzle store reports simulation **on** if the user's profile row is missing.

### D-022 🤖 Tests run on Vitest + PGlite (Postgres in WASM): Accepted
- **Why:** Real migrations and real trigger behavior with no Docker, no cloud DB, and no sandbox problems. The full suite runs in ~2s.
- **Packages:** `vitest`, `@electric-sql/pglite`, `@electric-sql/pglite-pgvector` (dev only).

### D-023 🤖 `@types/node` bumped from ^20 to ^22: Accepted
- **Why:** Vitest 5 requires it, and the local runtime is Node 22. Spec §9 targets Node 24; bump again when we move.

### D-024 🤖 Pinned exact versions for the new core deps: Accepted
- `ai@7.0.118`, `zod@4.6.5`, `drizzle-orm@0.45.3`, `drizzle-kit@0.31.11`. Drizzle 1.0 is still RC, so we're staying on the stable 0.45 line.

---

## Open (need your decision)

| # | Question | Default until decided |
|---|---|---|
| O-1 | Login: Clerk or Auth.js? | Neither; schema is provider-neutral (D-004) |
| O-2 | Queue: Vercel Queues or QStash? | Not used yet |
| O-3 | Email bodies: encrypted & not searchable, or plaintext? | Encrypted (per `docs/architecture.md` §3.3) |
| O-4 | Embedding model / vector size | Not used yet |
| O-5 | Money threshold for payments | $0 (D-012) |
| O-6 | Kill switch: pause autonomy (current) or freeze everything? | Pause autonomy (D-013) |
