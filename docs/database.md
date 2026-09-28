# Database Architecture

> Spec reference: `DIGITAL_TWIN.md` §8 (Storage), §10 (Data Model)
> Detailed per-feature tables live in `docs/features/*.md` on each feature branch. This doc is the shared, big-picture view.

---

## 1. What we need

| Need | Choice | Why |
|---|---|---|
| Main database | **Postgres (Neon)** | Relational data, JSONB for flexible fields, serverless, branch per environment/PR |
| Semantic memory / search | **pgvector** extension (same Postgres) | Memories, contacts, docs, and task dedupe are all searchable by meaning, with no extra service |
| Full-text search | Postgres `tsvector` + GIN | Hybrid search (keyword + vector) |
| Encryption | App-level envelope encryption (`ENCRYPTION_KEY`) | OAuth tokens and email bodies are encrypted before they reach the DB |
| Queue / jobs / rate limits | **Upstash** (Redis / QStash) or Vercel Queues | Webhook fan-out, background sync, per-action rate limits |
| Durable workflows | Vercel Workflow (its own state) | Long waits (approvals, email replies) without holding DB connections |
| ORM / migrations | **Drizzle ORM + drizzle-kit** (recommended) | Type-safe TypeScript schema, SQL-first, works with Neon serverless driver |

**Connections:**
- `DATABASE_URL`: pooled (PgBouncer), for the app and serverless functions.
- `DATABASE_URL_UNPOOLED`: direct, for migrations and long-running jobs.

**Environments:** one Neon project with branches `main` (prod), `dev`, and short-lived preview branches per PR.

---

## 2. Big picture

```
                          ┌──────────────┐
                          │    users     │
                          └──────┬───────┘
      ┌───────────────┬──────────┼───────────┬────────────────┬──────────────┐
      ▼               ▼          ▼           ▼                ▼              ▼
 ┌─────────┐   ┌────────────┐ ┌───────┐ ┌──────────┐   ┌───────────┐  ┌────────────┐
 │ Identity│   │Integrations│ │ Data  │ │ Knowledge│   │  Agency   │  │ Comms      │
 │ profile │   │ tokens     │ │ mirror│ │ memory   │   │ policies  │  │ notifs     │
 │ prefs   │   │ sync state │ │ email │ │ contacts │   │ approvals │  │ convos     │
 └─────────┘   └────────────┘ │ events│ │ docs     │   │ actions   │  │ channels   │
                              │ tasks │ │ vectors  │   │ (audit)   │  └────────────┘
                              └───────┘ └──────────┘   └───────────┘
```

Every table has `user_id` (the app is single-user now, but multi-user ready), plus `created_at` and `updated_at` timestamps.

---

## 3. Domains & tables

### 3.1 Identity & settings
| Table | Purpose |
|---|---|
| `users` | Account (from Auth.js / Clerk) |
| `user_profile` | Name, timezone, working hours, tone, preferences (JSONB) |
| `notification_prefs` | Brief times, quiet hours, channel routing |
| `channel_identities` | Linked Telegram/Slack/SMS accounts (verified) |
| `push_subscriptions` | Web push endpoints |

### 3.2 Integrations
| Table | Purpose |
|---|---|
| `integrations` | Provider, granted scopes, **encrypted** access/refresh tokens, status, health |
| `sync_state` | Per-resource cursors: Gmail `historyId`, Calendar `syncToken`, watch channel expiry |

### 3.3 Mirrored data (email, calendar, tasks)
| Table | Purpose |
|---|---|
| `email_threads`, `email_messages` | Gmail mirror + triage results + summaries (bodies encrypted) |
| `email_drafts`, `follow_ups`, `extracted_items` | Drafts pending approval, nudges, flights/receipts/tasks found in mail |
| `calendars`, `events` | Unified calendar across providers |
| `protected_blocks`, `calendar_rules`, `scheduling_requests` | Focus/gym blocks, auto-accept rules, scheduling workflows |
| `tasks`, `projects`, `goals`, `goal_checkins` | Unified task list + long-term goals |

### 3.4 Knowledge & memory (pgvector)
| Table | Purpose |
|---|---|
| `memories` | Facts, preferences, patterns, with source, confidence, and `embedding` |
| `contacts`, `interactions`, `contact_edges` | Contact graph + relationship history |
| `documents`, `chunks` | Personal knowledge base, chunked + embedded |

### 3.5 Agency (policy, approvals, audit)
| Table | Purpose |
|---|---|
| `policies` | Action type → autonomy level (L0–L4) + conditions |
| `approvals` | L2 queue: params hash, preview, expiry, decision |
| `actions` | **Append-only audit log**: what, why, trigger, result, undo info |
| `kill_switch`, `rate_limits` | Global pause + outgoing limits |
| `watchers` | Price/package/flight triggers |

### 3.6 Communication & intelligence
| Table | Purpose |
|---|---|
| `notifications` | Every alert/brief: priority, channel, status |
| `conversations`, `messages` | Chat history with the twin (all channels) |
| `insights`, `insight_feedback`, `insight_mutes` | Proactive suggestions + feedback |

---

## 4. Key relationships

```
users 1─* integrations 1─* sync_state
users 1─* email_threads 1─* email_messages
users 1─* calendars 1─* events
tasks  *─1 projects,  tasks *─1 goals,  tasks ─ source_ref → email/event
contacts 1─* interactions ─ ref → email/event/message
actions 1─0..1 approvals          (every approval belongs to an action)
actions ─ trigger.ref → email_messages / events / messages   (provenance)
notifications ─ source_ref → any entity
memories ─ evidence_refs → email/chat/event
```

Cross-domain references (`source_ref`, `evidence_refs`) are stored as `{type, id}` pairs, so one table can point at several kinds of entities.

---

## 5. Security & privacy

- **Encrypted at the app level:** OAuth tokens, email bodies, memory statements, document chunks. The DB only sees ciphertext. Key comes from `ENCRYPTION_KEY`, and each row stores `key_version` for rotation.
- **Tokens never leave the server** and are never passed to the LLM.
- **Audit log is append-only:** a trigger on `actions` rejects `DELETE` and any change to what was proposed and why; only lifecycle columns (status, result, error, undo, executed_at…) can be updated. It applies to every role, including the owner. Account deletion and retention jobs opt in with `SET LOCAL app.allow_audit_delete = 'on'`. See `drizzle/0002_actions_append_only.sql` and `docs/decisions.md` D-001.
- **Row-Level Security** (optional, later): `user_id = current_setting('app.user_id')` on every table, as a safety net.
- **Right to forget:** deleting a memory/contact also deletes its embeddings and derived rows. Only a tombstone is kept for audit.
- **Retention jobs:** nightly cleanup based on user retention settings (e.g. drop email bodies after N days, keep metadata).

---

## 6. Indexes & performance

- `(user_id, <time column>)` B-tree on every big table (`email_messages.sent_at`, `events.start_at`, `actions.created_at`).
- HNSW indexes on `embedding` columns (`vector_cosine_ops`).
- GIN on `tsvector` columns and on JSONB fields that are filtered often.
- Unique constraints for idempotency: `(user_id, provider, external_id)` on mirrored data, `dedupe_key` on notifications.
- Partition `actions` and `notifications` by month once they grow.

---

## 7. Extensions

```sql
CREATE EXTENSION IF NOT EXISTS vector;     -- pgvector
CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext;     -- case-insensitive emails
```

---

## 8. Build order (matches the roadmap)

| Phase | Tables |
|---|---|
| 0: Foundation | `users`, `user_profile`, `integrations`, `sync_state`, `actions`, `policies` |
| 1: Observer | `email_threads`, `email_messages`, `calendars`, `events`, `notifications`, `notification_prefs` |
| 2: Assistant | `approvals`, `email_drafts`, `tasks`, `projects`, `conversations`, `messages`, `channel_identities` |
| 3: Delegate | `memories`, `contacts`, `interactions`, `protected_blocks`, `calendar_rules`, `scheduling_requests`, `kill_switch`, `rate_limits` |
| 4: Twin | `documents`, `chunks`, `goals`, `goal_checkins`, `insights*`, `watchers` |

---

## 9. Open questions

- Drizzle vs. Prisma: Drizzle recommended (lighter, SQL-like, good with serverless).
- Embedding model and dimension (affects `vector(N)` columns).
- Neon region: pick the one closest to the Vercel deployment region.
- How long to keep raw email bodies vs. only metadata + summaries?
