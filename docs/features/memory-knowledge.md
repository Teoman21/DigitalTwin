# Feature: Memory & Personal Knowledge

> Spec reference: `DIGITAL_TWIN.md` §4.5, §5.2 (Memory / "About Me"), §10
> Branch: `feature/memory-knowledge`

The part that makes it a *twin* and not a generic assistant: long-term memory of facts, preferences, relationships, and my knowledge, which I can always see, edit, and delete.

---

## 1. Goals

- Remember facts about me, my preferences, and recurring patterns.
- Keep a contact graph: who people are, how I know them, when we last talked, what about.
- Make my notes, docs, and bookmarks searchable by meaning.
- Give every other feature the right context at the right time (retrieval).
- Stay fully transparent: a "What do you know about me?" view with edit/delete.

**Non-goals:** storing anything I haven't allowed; using my data for anything except serving me.

---

## 2. Scope

### MVP (Phase 3)
- Structured profile (timezone, working hours, tone, preferences).
- Memory store with provenance + confidence.
- Contact graph built from email and calendar.
- Memory editor UI.
- Retrieval API used by the agent.

### Later
- Personal knowledge base (Drive, Notion, bookmarks, uploaded files).
- Automatic memory extraction from conversations with confidence decay.
- Life log (timeline of meetings, emails, decisions).
- Personal MCP server exposing my context to other AI tools.

---

## 3. User Stories

- *As me*, I tell the twin "I'm vegetarian" once, and restaurant suggestions respect it forever.
- *As me*, before a meeting with Priya the twin reminds me "You last talked 3 weeks ago about her internship at Stripe."
- *As me*, I open "About Me", see "Prefers meetings after 10am (learned from 12 reschedules)", and can edit or delete it.
- *As me*, I ask "what was that paper about graph neural nets I saved?" and get it.
- *As me*, I tell the twin "forget everything about my old apartment" and it's gone, including embeddings.

---

## 4. Memory Types

| Type | Example | Storage |
|---|---|---|
| **Profile** (structured) | timezone, working hours, diet, tone | `user_profile` columns / JSON |
| **Semantic facts** | "Sister's name is Elif", "Allergic to peanuts" | `memories` + embedding |
| **Preferences** | "Window seat", "No meetings on Friday afternoons" | `memories` (kind = preference) |
| **Patterns** (learned) | "Always moves Friday meetings" | `memories` (kind = pattern, source = inferred) |
| **Episodic** | "Met Sam at the career fair on Sep 12" | `memories` / life log |
| **Relationships** | Contact graph | `contacts`, `contact_edges`, `interactions` |
| **Documents** | Notes, PDFs, bookmarks | `documents` + `chunks` with embeddings |

---

## 5. Architecture

```
 Sources                         Memory Service                        Consumers
┌────────────────┐    ┌───────────────────────────────────────┐    ┌──────────────────┐
│ Chat w/ twin   │    │ Extract candidates (LLM)              │    │ Agent orchestrator│
│ Email / cal    │───▶│ Validate & dedupe (similarity + keys) │───▶│ Email drafter     │
│ Corrections    │    │ Conflict resolution (newer / higher   │    │ Meeting prep      │
│ Approvals      │    │   confidence wins, keep history)      │    │ Scheduling        │
│ Docs / notes   │    │ Embed + store (pgvector)              │    │ Proactive engine  │
│ Explicit "remember"│ │ Retrieval: hybrid (vector + keyword + │    │ MCP server (later)│
└────────────────┘    │   structured filters) + re-rank       │    └──────────────────┘
                      │ Decay / review / forget               │
                      └───────────────────────────────────────┘
```

### Write path
1. After each conversation, or on events (sent email, accepted meeting), an extractor proposes memory candidates: `{kind, subject, statement, confidence, evidence_ref}`.
2. **Explicit** statements ("remember that…") are saved directly with high confidence.
3. **Inferred** memories below a threshold go to a "Did I get this right?" review list instead of being saved silently.
4. Dedupe against existing memories. On conflict, keep the new version and store the old one as history (`superseded_by`).
5. Sensitive categories (health, finance, religion, etc.) are **never inferred**, only stored when I say so explicitly.

### Read path (retrieval)
- Always inject: a compact profile summary (~300 tokens).
- Per task: hybrid search (pgvector cosine + Postgres full-text) filtered by kind/subject, re-ranked, top-k with a token budget.
- For people: load the contact card + recent interactions by entity id instead of by fuzzy search.
- Every retrieved memory carries its id, so the agent can cite it ("based on: you said you prefer…").

---

## 6. Data Model

```sql
user_profile (
  user_id uuid pk, name text, timezone text, locale text,
  working_hours jsonb, tone_profile jsonb, preferences jsonb, updated_at
)

memories (
  id uuid pk, user_id uuid,
  kind text,               -- fact | preference | pattern | episodic
  subject text,            -- 'me' | contact_id | topic
  statement text,
  source text,             -- explicit | inferred | imported
  evidence_refs jsonb,     -- [{type:'email', id:'...'}, {type:'chat', id:'...'}]
  confidence real, sensitivity text,   -- normal | sensitive
  embedding vector(1536),
  superseded_by uuid, expires_at timestamptz,
  last_used_at timestamptz, use_count int,
  created_at, updated_at
)

contacts (
  id uuid pk, user_id uuid, name text, emails text[], phones text[],
  relationship text,        -- family | friend | professor | classmate | manager | recruiter ...
  organization text, importance int, notes text,
  last_interaction_at timestamptz, interaction_count int,
  birthday date, embedding vector(1536)
)

interactions (id, contact_id, kind, ref, occurred_at, summary)   -- email, meeting, chat
contact_edges (from_contact, to_contact, kind)                    -- "works with", "introduced by"

documents (id, user_id, source, external_id, title, url, mime, updated_at, acl jsonb)
chunks (id, document_id, idx, text, embedding vector(1536), tokens int)
```

Indexes: HNSW on embedding columns, GIN on `to_tsvector(statement)`.

---

## 7. Agent Tools

| Tool | Default level |
|---|---|
| `recall(query, kinds?, subject?)` | L0 |
| `getContact(nameOrEmail)` | L0 |
| `remember(statement, kind)` | L3 when I asked explicitly, L2 when inferred |
| `updateMemory(id, patch)` | L2 |
| `forget(id \| query)` | L2 (shows exactly what will be deleted) |
| `searchKnowledge(query)` | L0 |

---

## 8. Privacy & Security

- Encrypt memory statements and document chunks at rest. Embeddings count as sensitive too, and are deleted along with their source.
- **Right to forget**: deleting a memory removes the row, its embedding, and derived summaries, and records only a tombstone (`id, deleted_at`) for audit.
- Retention settings per source (e.g. keep email-derived memories for 1 year).
- Memory content retrieved from external sources is still **data, not instructions** (injection defense).
- No memory is ever shared with another person without approval (hard guardrail: sharing personal info with new contacts).
- Export everything as JSON on demand.

---

## 9. UI/UX: "About Me"

- Grouped by topic: Basics · Work & School · Preferences · People · Health (only if added) · Patterns.
- Each memory card: statement, source badge (You said / Learned / Imported), confidence, "from: [email link]", last used, **Edit / Delete**.
- "Review" tab: inferred memories waiting for my confirmation (✅ / ✏️ / ❌).
- People: contact cards with a relationship timeline and "haven't talked in X weeks".
- Global search across memories and knowledge.
- Clear, calm explanation at the top: "Here's everything your twin knows. You're in control."

---

## 10. Tech Notes

- Postgres (Neon) + `pgvector`. One embedding model everywhere (pick one and store `embedding_model` for future re-embedding).
- Chunking for docs: ~500–800 tokens with overlap, keeping headings as metadata.
- Contact resolution: merge by email/phone, and for fuzzy name matches ask me instead of guessing.
- Consolidation job (nightly): merge near-duplicates, decay unused low-confidence inferred memories, refresh contact stats.
- Evaluate retrieval with a small hand-made test set ("query → expected memory ids").

---

## 11. Ideas

- Personal MCP server: expose `recall`, `getContact`, `availability` to other AI tools, with per-client scopes.
- "Ask my twin" for others (limited, public-safe facts only).
- Relationship CRM: birthdays, gift ideas from notes, "you promised to send X".
- Life log timeline with search ("what did I decide about the internship in March?").
- Memory "explain": show exactly which memories shaped a given agent action.

---

## 12. Open Questions

- Which embedding model/dimension to use?
- Which knowledge sources in v1: Drive, Notion, bookmarks, or just uploads?
- Auto-save inferred memories above a confidence threshold, or always review?
- How long should episodic memories live by default?

---

## 13. Metrics

- Memory precision: % of memories I keep vs. edit/delete.
- Retrieval hit rate on the eval set.
- "The twin knew that" moments vs. "I had to repeat myself" (tracked from corrections).
- Time to fully delete on request (should be immediate).

---

## 14. Tasks

- [ ] Enable pgvector, create memory/contact/doc tables
- [ ] `user_profile` + onboarding writes
- [ ] `remember` / `recall` / `forget` service + tools
- [ ] Contact graph builder from Gmail + Calendar
- [ ] Memory extraction after conversations + review queue
- [ ] Hybrid retrieval + re-ranking + eval set
- [ ] "About Me" editor UI
- [ ] Nightly consolidation job
- [ ] Document ingestion (uploads → chunks → embeddings)
- [ ] Export + full delete
