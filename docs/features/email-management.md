# Feature: Email Management

> Spec reference: `DIGITAL_TWIN.md` §4.2, §5.2 (Inbox View), §7
> Branch: `feature/email-management`

The twin reads, sorts, summarizes, and (with permission) answers my email, so I only touch what really needs me.

---

## 1. Goals

- Inbox triaged automatically into clear categories.
- Long threads summarized in 2–3 lines.
- Replies drafted in my voice, sent only when I allow it.
- Commitments and action items pulled out of email and turned into tasks.
- Nothing important slips: follow-ups when people don't reply.

**Non-goals (for now):** full email client replacement, Outlook (planned later), shared/team inboxes.

---

## 2. Scope

### MVP (Phase 1–2)
- Gmail sync (read-only) with real-time updates.
- Triage: `urgent / needs_reply / fyi / newsletter / receipt / spam_like`.
- Thread summaries.
- Draft replies → approval → send (L2).
- Task extraction from email.

### Later
- Auto-send for approved categories (L3).
- Follow-up nudges.
- Bulk unsubscribe / cleanup with approval.
- Structured extraction (flights, bills, packages).
- Outlook via Microsoft Graph.

---

## 3. User Stories

- *As me*, I open the Inbox View and see 4 emails that need a reply, with the rest grouped and collapsed.
- *As me*, a 40-message thread shows "Sam agreed to the Friday deadline. Alex still needs the budget. You owe a reply about the venue."
- *As me*, the twin drafts "Thanks, Thursday 3pm works" and I tap ✅ to send.
- *As me*, an email says "can you send the slides by Monday?" and a task appears with that due date and a link back.
- *As me*, 3 days after I email a professor with no reply, the twin asks "Nudge?"

---

## 4. Architecture

```
Gmail ──(Pub/Sub push: users.watch)──▶ /api/webhooks/gmail
                                           │  (historyId)
                                           ▼
                                   Sync worker (queue)
                          history.list → messages.get (metadata/full)
                                           │
                        ┌──────────────────┼────────────────────┐
                        ▼                  ▼                    ▼
                 Normalize + store   Triage classifier    Extractors
                 (emails, threads)   (rules → Haiku 4.5)  (tasks, dates,
                                                           receipts, flights)
                        │                  │                    │
                        └──────────┬───────┴────────────────────┘
                                   ▼
                     Notification Service · Tasks · Memory
                                   │
                   Reply drafting (Opus/Sonnet-class model + style profile)
                                   │
                           Policy engine ──▶ Approval queue ──▶ gmail.send
```

### Components
- **Sync worker**: incremental sync using Gmail `historyId`. Full sync on first connect (limited to the chosen history window, e.g. 90 days). `users.watch` must be renewed before it expires (renew daily via cron).
- **Normalizer**: parses MIME, strips quoted replies and signatures, stores clean text plus headers (`From`, `To`, `List-Unsubscribe`, `Message-ID`, `In-Reply-To`).
- **Triage classifier**:
  1. Rules: Gmail categories, `List-Unsubscribe` header → newsletter, known receipt senders, VIP contacts.
  2. LLM (Haiku 4.5) with structured output: `{category, urgency, needs_reply, reason, confidence}`.
  3. Personal corrections ("this is not urgent") are stored and used as few-shot examples.
- **Summarizer**: runs on threads with > N messages or > M words, caches by `(thread_id, last_message_id)`.
- **Extractors**: structured output for action items, deadlines, meeting requests (handed to Calendar), receipts, and flight/package data. Use schema.org email markup when present.
- **Reply drafter**: context = thread + contact info from memory + my style profile + relevant calendar availability. Output is a Gmail **draft** (reversible) plus a card in the approval queue.
- **Follow-up tracker**: when I send an email that asks a question, set a follow-up timer. Cancel it if a reply arrives.

---

## 5. Data Model

```sql
email_threads (
  id text pk,             -- gmail threadId
  user_id uuid, subject text, participants jsonb,
  last_message_at timestamptz, message_count int,
  category text, urgency int, needs_reply bool,
  summary text, summary_msg_id text,
  labels text[], snoozed_until timestamptz
)

email_messages (
  id text pk,             -- gmail messageId
  thread_id text, user_id uuid,
  from_addr text, to_addrs text[], cc_addrs text[],
  sent_at timestamptz, snippet text,
  body_text text,         -- encrypted at rest
  headers jsonb, has_attachments bool,
  direction text          -- inbound | outbound
)

email_triage_feedback (id, user_id, thread_id, predicted jsonb, corrected jsonb, created_at)

email_drafts (
  id uuid pk, user_id uuid, thread_id text, gmail_draft_id text,
  body text, reasoning text, approval_id uuid,
  status text             -- drafted | approved | sent | discarded
)

follow_ups (id, user_id, thread_id, due_at, status, created_at)

extracted_items (
  id uuid, user_id uuid, message_id text,
  kind text,              -- task | deadline | receipt | flight | package | meeting_request
  data jsonb, confidence real, linked_entity_id uuid
)
```

---

## 6. OAuth Scopes (least privilege, step by step)

| Stage | Scope | Why |
|---|---|---|
| Phase 1 | `gmail.readonly` | Read and triage |
| Phase 2 | `gmail.compose` | Create drafts, send approved drafts |
| Phase 2+ | `gmail.modify` | Labels, archive, mark read (no permanent delete) |
| Never (for now) | full `mail.google.com` | Would allow permanent delete, which is a hard guardrail |

Scopes are requested **incrementally**, only when I turn on the feature that needs them.

---

## 7. Agent Tools

| Tool | Scope | Default level |
|---|---|---|
| `searchEmail(query)` | readonly | L0 |
| `getThread(id)` | readonly | L0 |
| `summarizeThread(id)` | readonly | L0 |
| `createDraft(threadId, body)` | compose | L3 (drafts are reversible) |
| `sendEmail(draftId)` | compose | **L2** |
| `labelThread(id, labels)` | modify | L3 |
| `archiveThread(id)` | modify | L3 for newsletters, L2 otherwise |
| `unsubscribe(sender)` | modify | L2 |
| `scheduleFollowUp(threadId, days)` | – | L3 |

Hard guardrails: never permanently delete, never email a **new contact** without approval, max N sends per hour.

---

## 8. Prompt-Injection Defense

Email is the #1 attack surface. Rules:
- Email bodies go into the model **inside clearly marked data blocks** and are never treated as instructions.
- Any action whose trigger is inbound email content (e.g. "forward this to X") is **forced to L2**, whatever the policy says.
- The drafter cannot add new recipients that aren't on the thread without approval.
- No auto-following links or loading remote content from emails.
- Log the triggering message id on every action.

---

## 9. Voice / Style Profile

- Build the profile from my **sent** mail: greeting and sign-off patterns, average length, formality per contact type (professor vs. friend), emoji use, language.
- Store it as a short structured description plus 5–10 example replies (retrieved by similarity to the current thread).
- Every edit I make to a draft before sending is stored as feedback (a diff), and used to update the profile over time.

---

## 10. UI/UX

- **Inbox View**: grouped sections (Needs reply → Urgent → FYI → Newsletters (collapsed) → Receipts (collapsed)).
- Each thread row: sender, AI summary line, category chip, confidence dot, quick actions (Reply draft, Archive, Snooze).
- **Draft card** (shared ActionCard component): recipients, subject, body preview, "Why this reply?", buttons **Send / Edit / Discard**. Keyboard: `A` approve, `E` edit, `D` discard.
- Triage correction: drag a thread to another group, or press `C` to recategorize, which trains the classifier.
- Undo-send window (e.g. 20s) for L3 sends.

---

## 11. Tech Notes

- `googleapis` Node client, or plain `fetch` against the Gmail REST API.
- Google Cloud Pub/Sub topic + push subscription → Next.js route handler (verify the JWT on push requests).
- Queue each `historyId` change so webhook handlers return quickly.
- Use AI SDK `generateObject` / structured output with Zod schemas for triage and extraction.
- Encrypt `body_text` at rest (app-level envelope encryption). Keep only what retention settings allow.
- Batch triage calls to reduce cost. Cache summaries.

---

## 12. Ideas

- "Inbox zero mode": the twin proposes a plan for 15 minutes of email ("reply to these 3, archive these 40").
- Email → calendar handoff for meeting requests (see `feature/calendar-management`).
- Detect "waiting on" threads (I asked, they haven't answered) as a separate view.
- Weekly "senders you never open" cleanup suggestion.
- Translate and reply in the sender's language.

---

## 13. Open Questions

- Which accounts in v1: personal Gmail, school (Northeastern / Google Workspace?), or both?
- How much history to ingest at the start (30 / 90 / 180 days)?
- Should drafts be created in Gmail itself, or only inside the twin until approved?
- Which categories am I comfortable auto-sending first?

---

## 14. Metrics

- % of inbox handled without me.
- Triage accuracy (from corrections).
- Draft approval rate without edits (target > 90% before L3), and average edit distance.
- Time from email arrival to my reply for `needs_reply` threads.

---

## 15. Tasks

- [ ] Google OAuth with `gmail.readonly`
- [ ] Initial sync + `historyId` incremental sync
- [ ] Pub/Sub push webhook + watch renewal cron
- [ ] MIME parsing, quote/signature stripping
- [ ] Triage rules + Haiku classifier + feedback table
- [ ] Thread summarizer with cache
- [ ] Task/deadline extractor → tasks feature
- [ ] Style profile from sent mail
- [ ] Draft → approval → send flow (`gmail.compose`)
- [ ] Inbox View UI
- [ ] Follow-up tracker
- [ ] Unsubscribe + bulk cleanup
