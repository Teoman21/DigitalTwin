# System Architecture: Services, Data & Connectors

> Spec reference: `DIGITAL_TWIN.md` §7 (Security), §8 (Architecture), §9 (Stack), §10 (Data Model)
> Complements `docs/database.md` (big-picture data domains). This doc covers how the services are split, how they talk, the core schema, and every external API/connector.

---

## 1. Services map

One Next.js app on Vercel, split into **logical services** (folders under `src/server/`, not separate deployments). They share one database but only touch each other through function calls or queue messages, never through each other's tables.

```
                         ┌─────────────────────── OUTSIDE WORLD ───────────────────────┐
                         │ Google Pub/Sub · Google Calendar · Telegram · Resend · Cron │
                         └───────┬───────────────┬───────────────┬──────────────┬──────┘
                                 │ webhooks      │ webhooks      │ webhooks     │ schedule
┌────────────┐          ┌────────▼───────────────▼───────────────▼──────────────▼──────┐
│  Web UI    │  Server  │                    INGRESS  (route handlers)                 │
│ (RSC +     │  Actions │  verify signature → write raw event → enqueue → return 200   │
│  client)   ├─────────►│  /api/v1/*  (REST for mobile/Telegram/later clients)         │
└────────────┘          └──────────────────────────────┬───────────────────────────────┘
                                                       │  Vercel Queues (topics)
        ┌──────────────────────┬───────────────────────┼─────────────────────┬──────────────────┐
        ▼                      ▼                       ▼                     ▼                  ▼
┌──────────────┐     ┌──────────────────┐    ┌──────────────────┐   ┌──────────────┐   ┌──────────────┐
│ CONNECTORS   │     │ INTELLIGENCE     │    │ AGENT RUNTIME    │   │ MEMORY       │   │ NOTIFY       │
│ google-mail  │────►│ triage (Haiku)   │───►│ orchestrator     │◄─►│ extract      │   │ router       │
│ google-cal   │emit │ summarize        │emit│ (Vercel Workflow)│   │ retrieve     │   │ email/push/  │
│ telegram     │event│ extract items    │    │   ↓ tool call    │   │ contacts     │   │ telegram     │
│ ...          │     │ scoring          │    │ POLICY ENGINE    │   └──────────────┘   └──────▲───────┘
└──────▲───────┘     └──────────────────┘    │   ↓ allow/queue  │                             │
       │                                     │ APPROVALS (hook) │─────── "needs you" ─────────┘
       │          execute (w/ tokens)        │   ↓              │
       └─────────────────────────────────────┤ AUDIT (actions)  │
                                             └──────────────────┘
                     all services ──► Postgres (Neon + pgvector) · Blob (private) · Redis (locks/limits)
```

| Service | What it owns | Called by | Calls |
|---|---|---|---|
| **ingress** | Route handlers, webhook checks, auth | Outside world, UI | queue, domain services |
| **connectors/** | OAuth, tokens, syncing, raw API clients | Sync jobs, agent tools | Google, Telegram… |
| **intelligence** | Triage, summaries, extraction (cheap LLM calls with no side effects) | Queue consumers | AI Gateway, memory |
| **agent** | Chat, planning, tool calling, workflows | Chat UI, triggers, crons | policy, connectors, memory, notify |
| **policy** | Autonomy levels, guardrails, kill switch, rate limits, taint | agent (every tool call) | DB, Redis |
| **approvals** | Queue of L2 actions, pausing and resuming workflows | policy, UI, Telegram, push | Workflow hooks |
| **audit** | Append-only `actions` log, undo | Everything that acts | DB |
| **memory** | Facts, contacts, embeddings, search | agent, intelligence | DB (pgvector), AI Gateway embeddings |
| **notify** | Channel routing, quiet hours, dedupe, delivery | Everything | Resend, web push, Telegram |

**Main rule:** only **connectors** hold OAuth tokens, and only the **policy** step can let a connector *write*. Intelligence can read and classify, but it can never act.

---

## 2. How services talk to each other

### 2.1 Three ways services communicate

| Pattern | Use for | Tech |
|---|---|---|
| **Direct call** (same process) | Things the user is waiting on: page loads, chat, approve button | Plain TS function calls |
| **Queue event** (async, fan-out) | "Something happened": new email, calendar changed, action done | Vercel Queues topics + consumer groups |
| **Durable workflow** | Anything that waits: approvals, email negotiation, multi-step jobs | Vercel Workflow (steps + hooks + sleep) |

### 2.2 Event topics (the internal event system)

```
mail.message.received     → triage · contacts.touch · followups.check · jobs.reply-detect
mail.message.triaged      → notify (if urgent) · tasks.extract · agent (if L2+ auto-draft)
calendar.event.changed    → conflicts.check · notify (meeting changed) · prep.schedule
action.completed          → notify (L3 "did X · undo") · memory.learn · digest.append
approval.requested        → notify (push/telegram with buttons)
approval.decided          → workflow.resume · memory.learn (feedback signal)
conversation.turn.ended   → memory.extract
```

- Each topic has its own **consumer groups**, so triage and contact updates each get their own copy of the message and retry on their own.
- Delivery is **at-least-once**, so every consumer must be safe to run twice. A unique key per message, e.g. `(user_id, provider, external_id)`, plus `INSERT … ON CONFLICT DO NOTHING` makes that work.
- **Keeping the database and the queue in sync:** first commit the database write, then enqueue. If the process crashes in between, a reconciliation cron every 15 minutes catches rows with `triaged_at IS NULL` and re-queues them. That's simpler than a full outbox table, and it's enough for one user.

### 2.3 Key flows

**A. New email arrives**
```
Gmail ──push──► Pub/Sub ──POST──► /api/webhooks/gmail
   verify Google OIDC JWT → enqueue {emailAddress, historyId} → 200
queue: sync.gmail
   lock(integration) → history.list(startHistoryId) → messages.get(format=full)
   → encrypt body → upsert email_messages/threads → advance sync_state.cursor
   → emit mail.message.received (one per new message)
queue: triage
   Haiku(structured output: category, urgency, needs_reply, summary, action_items)
   → update message → emit mail.message.triaged
queue: notify / tasks / agent (fan-out)
```

**B. Agent wants to send a reply (L2)**
```
workflow "reply-to-thread" (started by triage or by the user in chat)
  step: build context (thread, contact, memories, tone)
  step: LLM draft  → tool call email.send({threadId, body})
  step: policy.evaluate → {decision: "approve", reason: "L2 + tainted(email)"}
  step: insert actions(status=pending) + approvals(expires_at, preview, params_hash)
  emit approval.requested  → push / telegram with [Approve][Edit][Deny]
  ── await hook(approval:<id>) ──  (can wait days, uses no compute)
  user taps Approve → /api/v1/approvals/:id/decide → resumeHook(...)
  step: re-check policy (kill switch? expired? params_hash still matches?)
  step: gmail.send → actions(status=done, undo={type:"trash_sent", id})
  emit action.completed
```
The **params_hash** check guarantees that what was approved is exactly what gets sent. Any edit creates a new hash and needs a new approval.

**C. Chat message**
```
UI useChat ──► POST /api/chat (streaming)
  load last N turns + retrieve memories (hybrid search) + today's context
  Opus 5.5 streamText with tools
  each tool.execute → policy.evaluate → run | return "queued for approval" card
  stream text + tool parts → UI renders ActionCards inline
  onFinish → persist messages → emit conversation.turn.ended
```
Short chat actions run inline. Anything that needs to wait (approvals, negotiations) starts a workflow, and the chat just shows its card.

---

## 3. Database architecture

### 3.1 Conventions (every table)
- `id uuid` (v7, sorts by time) · `user_id uuid` · `created_at` · `updated_at`
- Links across domains are **typed refs**: `source_type text + source_id uuid` (e.g. `email_message`, `event`, `chat_message`)
- Encrypted columns are `bytea` named `*_enc`, plus `key_version smallint`
- Mirrored data has a unique `(user_id, provider, external_id)` key, which is what makes jobs safe to run twice
- Soft delete (`deleted_at`) on user data; the **audit log is never deleted**

### 3.2 Core tables (Phase 0–2)

**Identity**
```
users              id, email citext unique, auth_provider_id
user_profile       user_id PK, display_name, timezone, working_hours jsonb,
                   tone jsonb, prefs jsonb, simulation_mode bool
```

**Integrations**
```
integrations       id, provider ('google'), account_email, scopes text[],
                   access_token_enc, refresh_token_enc, token_expires_at,
                   status ('active'|'needs_reauth'|'revoked'), last_error, last_synced_at
sync_state         integration_id, resource ('gmail'|'calendar:<id>'),
                   cursor text (historyId / syncToken),
                   watch_channel_id, watch_resource_id, watch_expires_at,
                   full_sync_required bool
                   UNIQUE(integration_id, resource)
webhook_events     id, source, external_id, payload jsonb, received_at, processed_at
                   UNIQUE(source, external_id)   -- raw inbox for replay/debug
```

**Email mirror**
```
email_threads      id, integration_id, external_id, subject, participants jsonb,
                   last_message_at, category, urgency smallint, needs_reply bool,
                   summary, snoozed_until
email_messages     id, thread_id, external_id, from_addr citext, to/cc jsonb,
                   sent_at, snippet, body_enc, labels text[],
                   triaged_at, triage jsonb, search tsv
                   UNIQUE(user_id,'gmail',external_id) · INDEX(user_id, sent_at desc)
email_drafts       id, thread_id, body, status, action_id → actions
```

**Calendar mirror**
```
calendars          id, integration_id, external_id, name, color, is_primary, sync_enabled
events             id, calendar_id, external_id, title, start_at, end_at, all_day,
                   location, attendees jsonb, status, etag,
                   created_by_agent bool, action_id → actions
                   INDEX(user_id, start_at)
```

**Agency** (the heart of the database)
```
policies           id, action_type ('email.send','event.accept',…), level smallint 0-4,
                   conditions jsonb (e.g. {from_domain:"northeastern.edu"}),
                   limits jsonb, UNIQUE(user_id, action_type, conditions_hash)

actions            id, action_type, kind, status
                   ('proposed'|'pending_approval'|'executing'|'done'|'failed'|'denied'|'undone'|'simulated'),
                   level_applied, title, summary, preview jsonb,
                   params jsonb, params_hash, reasoning, confidence real,
                   trigger_type ('chat'|'email'|'cron'|'event'), trigger_id,
                   tainted bool, sources jsonb,
                   result jsonb, error, undo jsonb, undo_expires_at,
                   workflow_run_id, created_at, executed_at
                   INDEX(user_id, created_at desc) · INDEX(status)

approvals          id, action_id UNIQUE → actions, hook_token, expires_at,
                   decision ('approved'|'denied'|'edited'|'expired'), decided_via
                   ('web'|'push'|'telegram'|'email'), decided_at, edited_params jsonb
system_state       user_id PK, kill_switch bool, kill_switch_at   -- one row
```

**Append-only is enforced with a trigger** (`drizzle/0002_actions_append_only.sql`):
- `DELETE` on `actions` is rejected, unless the transaction opts in with `SET LOCAL app.allow_audit_delete = 'on'` (account deletion, retention jobs).
- `UPDATE` may only change lifecycle columns (`status`, `result`, `error`, `undo`, `undo_expires_at`, `workflow_run_id`, `executed_at`, `updated_at`).
- A trigger was chosen over role grants because grants don't restrict the table owner, and on Neon the app and migrations often share the owner role. See `docs/decisions.md` D-001.

**Tasks, chat, notifications**
```
tasks              id, title, notes, due_at, priority, effort, status,
                   source_type/source_id, project_id, scheduled_event_id,
                   dedupe_embedding vector(N)
conversations      id, channel ('web'|'telegram'), title, last_message_at
messages           id, conversation_id, role, parts jsonb (AI SDK UIMessage parts), created_at
notifications      id, kind, priority, channel, title, body, payload jsonb,
                   source_type/source_id, dedupe_key UNIQUE, status, sent_at, read_at
notification_prefs user_id PK, brief_times jsonb, quiet_hours jsonb, routing jsonb
channel_identities id, channel, external_user_id, verified_at
push_subscriptions id, endpoint UNIQUE, p256dh, auth, user_agent
```

**Memory (Phase 3)**
```
memories           id, topic, statement_enc, statement_hash, embedding vector(N),
                   confidence, status ('active'|'pending'|'rejected'),
                   evidence jsonb [{type,id}], last_confirmed_at
contacts           id, name, emails citext[], relationship, importance smallint,
                   last_interaction_at, notes_enc, embedding vector(N)
interactions       id, contact_id, source_type/source_id, occurred_at, summary
```

### 3.3 Encryption vs. search

| Data | Stored as | Searchable by |
|---|---|---|
| Email body | encrypted | not searchable directly |
| Email subject, snippet, **summary** | plaintext | `tsvector` + embedding |
| Memory statement | encrypted | embedding only (vectors reveal meaning, which is acceptable here) |
| Tokens | encrypted | never |

Email search works on subject, snippet and summary. Full body search goes through Gmail's own search API, called live.

### 3.4 Neon setup
- Branches: `main` (prod), `dev`, and one preview branch per PR.
- Pick the region closest to the Vercel functions, e.g. `us-east-1` ↔ `iad1`.
- Pooled URL for the app, direct URL for migrations and long sync jobs.

---

## 4. Connectors & external APIs

### 4.1 One interface for every connector
```ts
interface Connector {
  provider: "google" | "telegram" | ...
  scopes: { read: string[]; write: Record<ActionType, string[]> }
  getClient(integrationId): AuthedClient        // handles refresh + lock
  sync?: { full(); incremental(cursor); watch(); renewWatch() }
  handleWebhook?(req): WebhookEvent[]
  tools: TwinTool[]                               // each declares actionType + scope + undo
}
```

**Refreshing tokens safely:**
- Two jobs can hit an expired token at the same moment, so take a lock around each refresh. Either a Postgres advisory lock or a Redis `SET NX` works.
- If Google returns `invalid_grant`, mark the integration `needs_reauth` and send a notification.

### 4.2 Google OAuth
- Flow: `/api/integrations/google/start?scopes=…` → consent screen → `/callback` → store the tokens.
- Always send `access_type=offline` and `include_granted_scopes=true`, and use a `state` cookie to prevent CSRF.
- Add scopes step by step. Start with `gmail.readonly`, `calendar.readonly`, `openid email`.
- Add `gmail.compose` (drafts) and `gmail.send` only when those actions are promoted. Add `gmail.modify` for archive and labels, and `calendar.events` for writing events.

**Gotchas:**
- `gmail.readonly` / `gmail.modify` are **restricted scopes**. While the OAuth app is in "Testing" mode, **refresh tokens expire every 7 days**. For personal use, switch it to "In production" without verification: you click through a warning screen once, and tokens stop expiring.
- School Google Workspace accounts may block unverified third-party apps (the admin controls this). A personal Gmail is safer for v1.

### 4.3 Gmail
| Piece | API | Notes |
|---|---|---|
| First sync | `messages.list` + `messages.get` (batched) | Limit to N days |
| Incremental | `history.list(startHistoryId)` | A 404 means the history is too old → full resync |
| Push | `users.watch(topicName)` | Expires in 7 days → daily renew cron |
| Webhook auth | Pub/Sub push with **OIDC token** | Check the JWT issuer, audience = your URL, and the service-account email |
| Write tools | `drafts.create`, `messages.send`, `messages.modify` | No real undo for sent mail |

Gmail has no real "unsend". So the L3 undo toast for emails needs a **delayed send**: the workflow sleeps ~30s, then sends unless cancelled.

### 4.4 Google Calendar
| Piece | API | Notes |
|---|---|---|
| Sync | `events.list(syncToken)` | A 410 means the token is expired → full resync |
| Push | `events.watch` per calendar | The webhook has **no payload**, only headers (`X-Goog-Channel-ID`, `X-Goog-Resource-State`), so you re-sync with the token |
| Webhook auth | `X-Goog-Channel-Token` = a secret you set | Compare in constant time |
| Free/busy | `freebusy.query` | For finding open slots |
| Write tools | `events.insert/patch/delete`, RSVP via patching `attendees` | Undo = the reverse patch, saved from the `etag` and a snapshot taken before the change |

### 4.5 Vercel AI Gateway (all LLM and embedding calls)
- Model strings: `anthropic/claude-haiku-4.5` (triage), `anthropic/claude-opus-5.5` (agent), plus an embedding model (open choice).
- One place to see usage, set budgets, and fall back to another model if one is down.
- Every call is tagged with `user_id` and a feature name so you can see cost per feature.

### 4.6 Telegram Bot API
- Register with `setWebhook(url, secret_token)`; each request carries the `X-Telegram-Bot-Api-Secret-Token` header.
- **Linking the account:** the web app shows a one-time code → the user sends it to the bot → the bot saves the `chat_id` in `channel_identities`. Updates from any other chat are ignored.
- **Approval buttons:** `callback_data` is limited to **64 bytes**, so send a short `a:<approvalId>:y`. The server then checks that the chat_id belongs to the user and the approval is still pending.

### 4.7 Resend
- Outgoing: briefs and alerts built with React Email.
- Incoming ("reply to give instructions"): Resend inbound webhook (verify against current docs), **or** skip inbound entirely and watch the user's own Gmail for replies to the brief (matched by the `In-Reply-To` header). The second option is one less connector.

### 4.8 Web push
- VAPID keys + a service worker in the PWA, using the `web-push` library.
- If sending returns `410 Gone`, delete that subscription.
- Notification actions ("Approve"/"Deny") call `/api/v1/approvals/:id/decide` with a short-lived signed token.

### 4.9 Vercel Cron

| Schedule | Job |
|---|---|
| Hourly | "Is it brief time in the user's timezone?" → morning/evening brief workflow |
| Daily | Renew Gmail/Calendar watches · retention cleanup · expire approvals |
| Every 15 min | Reconciliation (missed webhooks, untriaged messages) |
| Weekly | Weekly review workflow |

All cron routes check `Authorization: Bearer $CRON_SECRET`.

### 4.10 Later connectors
These use the same interface:
- Vercel Blob (private) for resumes and documents
- Vercel Sandbox + Playwright for job application forms
- Greenhouse/Lever/Ashby public board APIs for job listings
- Google Maps Routes for travel time, Canvas, GitHub, Notion

---

## 5. API surface

```
# UI-facing (also usable by mobile later)
POST   /api/chat                              streaming agent
GET    /api/v1/today                          timeline + needs-you + what-I-did
GET    /api/v1/approvals?status=pending
POST   /api/v1/approvals/:id/decide           {decision, editedParams?}
GET    /api/v1/actions?cursor=&kind=          activity log
POST   /api/v1/actions/:id/undo
GET/PUT /api/v1/policies
GET/POST/PATCH/DELETE /api/v1/memories
GET    /api/v1/inbox?category=
GET    /api/v1/calendar?from=&to=
CRUD   /api/v1/tasks
POST   /api/v1/system/kill-switch
GET/DELETE /api/v1/integrations/:id           status / revoke

# OAuth
GET    /api/integrations/google/start
GET    /api/integrations/google/callback

# Webhooks (no user session; each verified its own way)
POST   /api/webhooks/gmail       Google OIDC JWT
POST   /api/webhooks/gcal        channel token
POST   /api/webhooks/telegram    secret header
POST   /api/webhooks/resend      svix signature

# Cron
GET    /api/cron/{tick,renew-watches,reconcile,retention,weekly}   CRON_SECRET

# Queue consumers (called by Vercel Queues)
/api/queues/{sync-gmail,sync-gcal,triage,extract-tasks,notify,memory-extract}
```

---

## 6. Open decisions

1. **Vercel Queues (beta) vs. Upstash QStash:** Queues fits better (topics + consumer groups match §2.2) but is in beta. QStash is proven but doesn't do fan-out as cleanly. Leaning Vercel Queues.
2. **Email bodies:** encrypted + not searchable (current proposal), or plaintext for full search?
3. **Embedding model:** fixes `vector(N)`. Options: `openai/text-embedding-3-small` (1536, cheap) or a Voyage model through the Gateway.
4. **Instructions by email:** Resend inbound, or watch replies in the user's own Gmail?
5. **`webhook_events` raw table:** helpful for replay and debugging, but it stores raw payloads. Keep it with a 7-day retention?
