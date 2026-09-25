# Digital Twin — Personal Autonomous Assistant

> A personal AI agent that knows my context, manages my time and communication, keeps me informed, and handles routine things on my behalf, always within limits I set.

---

## 1. Objective

Build a **digital twin**: an AI agent that works as an extension of me. It should:

1. **Know me**: my schedule, priorities, contacts, preferences, habits, and ongoing projects.
2. **Keep me informed**: send me email, push, or chat notifications about things that matter, and filter out the rest.
3. **Manage my time**: read, organize, and (with permission) write to my calendar.
4. **Act on my behalf**: handle routine tasks on its own, and ask me before doing anything sensitive.
5. **Improve over time**: learn from my feedback, corrections, and approvals.

**Success looks like:** I spend less time on email, scheduling, and admin work, I miss fewer important things, and I trust the agent enough to let it do more over time.

---

## 2. Core Principles

| Principle | What it means |
|---|---|
| **Human in control** | I choose what the agent can do alone and what needs my approval. |
| **Least privilege** | Each integration gets only the OAuth scopes it needs. Scopes can be revoked at any time. |
| **Transparent** | Every action is logged with *what*, *why*, and *what triggered it*. Nothing happens silently. |
| **Reversible first** | Prefer actions that can be undone (drafts, tentative events, archiving instead of deleting). |
| **Privacy by default** | My data stays mine: encrypted at rest, never used for anything except serving me. |
| **Speaks like me** | When it writes as me, it matches my tone, and it never pretends to be human if asked directly. |

---

## 3. Autonomy Levels

Each type of action gets its own autonomy level, and I can change it per action:

| Level | Name | Behavior | Example |
|---|---|---|---|
| **L0** | Observe | Read-only. Summarizes and informs. | "You have 3 meetings tomorrow." |
| **L1** | Suggest | Proposes an action. I do it myself. | "You might want to decline the 4pm; it conflicts with your gym block." |
| **L2** | Draft & Approve | Prepares the action and waits for one-tap approval. | Drafts an email reply and I tap ✅ to send. |
| **L3** | Act & Notify | Acts on its own, then tells me (with undo). | Accepts a meeting from my manager during free hours. |
| **L4** | Fully Autonomous | Acts silently, and the action only shows up in the daily digest. | Archives newsletters, labels receipts. |

**Default:** Everything starts at L0–L2. I promote actions to L3/L4 as I build trust.

**Hard guardrails (never autonomous, no matter the setting):**
- Sending money or making purchases above a set threshold
- Deleting data permanently
- Sharing personal or sensitive information with new contacts
- Accepting legal or contractual commitments
- Messaging someone for the first time as me

---

## 4. Features

### 4.1 Notifications & Briefings
- **Morning brief** (email/push): today's calendar, top emails, deadlines, weather, travel time to the first meeting.
- **Evening wrap-up**: what got done, what the agent did for me, and what's pending for tomorrow.
- **Weekly review**: time spent by category, meetings vs. focus time, unanswered threads, upcoming big events.
- **Smart alerts**: urgent email from key people, meeting changes, leave-now reminders, deadlines coming up.
- **Channel routing**: urgent → push/SMS, important → email, low priority → digest only.
- **Quiet hours** and do-not-disturb awareness.

### 4.2 Email Management
- Triage the inbox: urgent / needs reply / FYI / newsletters / receipts / spam.
- Summarize long threads in 2–3 lines.
- Draft replies in my voice. Send them on their own for approved categories.
- Detect action items and commitments in email and turn them into tasks.
- Follow up automatically: "They haven't replied in 3 days. Nudge?"
- Unsubscribe from and bulk-clean low-value senders (with approval).
- Extract things like flight confirmations, bills, and packages into structured data.

### 4.3 Calendar Management
- Read all my calendars (personal, school, work) as one merged view.
- **Schedule meetings for me**: find open slots, propose times, negotiate over email, book.
- Protect focus time, gym, meals, and sleep by blocking them automatically.
- Detect and resolve conflicts, or bring them to me with suggested fixes.
- Add travel and buffer time between in-person events.
- Prepare for meetings: attendee context, the last emails with them, relevant docs, an agenda.
- Follow up after meetings: notes, action items, and follow-up emails.
- Create events from natural language: "Lunch with Alex next Tuesday near campus."

### 4.4 Task & Goal Management
- A single task list gathered from email, calendar, chat, and voice notes.
- Prioritize by deadline, importance, and effort.
- Schedule tasks into open calendar slots (time blocking).
- Track long-term goals (fitness, learning, projects) with regular check-ins.
- Deadline tracking for school or work (assignments, exams, submissions).

### 4.5 Memory & Personal Knowledge
- **Long-term memory**: facts about me, preferences, relationships, recurring patterns.
- **Contact graph**: who people are, how I know them, when we last talked, what we discussed.
- **Personal knowledge base**: notes, documents, and bookmarks, searchable by meaning.
- **Preferences profile**: meeting preferences, writing tone, food, travel, working hours.
- A "What do you know about me?" view where I can edit or delete any memory.

### 4.6 Autonomous Actions (with authorization)
- Reply to routine emails (confirmations, scheduling, thank-yous).
- Accept or decline meeting invites based on rules.
- Reschedule when conflicts come up.
- Pay recurring bills, and remind me before they are due.
- Book restaurants, appointments, or travel (L2 by default).
- Fill in forms using stored profile data.
- Watch prices, packages, flights, or job postings and act on triggers.

### 4.7 Interfaces
- **Web dashboard**: activity log, approvals queue, settings, memory editor.
- **Chat**: talk to my twin over Telegram, Slack, WhatsApp, or SMS.
- **Email**: reply to the agent's emails to give it instructions ("Yes, book it").
- **Voice**: quick commands and voice-note capture.
- **Mobile push**: one-tap approve/deny for L2 actions.

### 4.8 Proactive Intelligence
- Spot patterns: "You always move Friday meetings. Want me to block Fridays?"
- Remind me about relationships: "You haven't talked to Mom in 2 weeks."
- Warn about overload: "Next week has 28 hours of meetings. Want me to decline some optional ones?"
- Surface opportunities: relevant events, deadlines, or openings based on my interests.

---

## 5. Integrations

| Category | Services (initial → later) |
|---|---|
| Email | Gmail → Outlook |
| Calendar | Google Calendar → Outlook, Apple Calendar (CalDAV) |
| Messaging | Telegram / Slack → WhatsApp, SMS (Twilio), Discord |
| Tasks | Built-in → Todoist, Notion, Linear |
| Docs & Notes | Google Drive, Notion |
| School / Work | Canvas, GitHub |
| Location & Travel | Google Maps (travel time), flight status APIs |
| Finance *(later, read-only first)* | Plaid, bank notifications |
| Health *(optional)* | Apple Health / Google Fit |

---

## 6. Authorization & Security

- **OAuth 2.0** for every integration, with minimal scopes (e.g. `calendar.readonly` first, `calendar.events` only after I opt in).
- **Encrypted token storage.** Refresh tokens are never logged or exposed to the LLM.
- **Scoped tool permissions**: each agent tool declares the scope and autonomy level it requires.
- **Approval queue**: L2 actions wait for approval, with an expiry and a clear diff of what will happen.
- **Audit log**: timestamp, action, reasoning, inputs, outcome, and an undo link.
- **Kill switch**: one button pauses all autonomous actions right away.
- **Prompt-injection defense**: content from email, web, and documents is treated as *untrusted data*, never as instructions. High-risk actions triggered by outside content always need approval.
- **Rate limits** on outgoing actions (e.g. max N emails per hour sent as me).
- **Data retention controls**: I choose what is stored and for how long.

---

## 7. High-Level Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                         Interfaces                           │
│   Web Dashboard · Chat (Telegram/Slack) · Email · Push       │
└───────────────────────────────┬──────────────────────────────┘
                                │
┌───────────────────────────────▼──────────────────────────────┐
│                      Agent Orchestrator                      │
│   LLM reasoning · planning · tool calling · policy checks    │
│  ┌────────────┐ ┌─────────────┐ ┌──────────────────────────┐ │
│  │ Policy /   │ │ Approval    │ │ Durable workflows        │ │
│  │ Autonomy   │ │ Queue       │ │ (long-running, retries,  │ │
│  │ Engine     │ │             │ │  wait-for-human)         │ │
│  └────────────┘ └─────────────┘ └──────────────────────────┘ │
└───────┬─────────────────┬─────────────────┬──────────────────┘
        │                 │                 │
┌───────▼──────┐  ┌───────▼───────┐  ┌──────▼──────────────────┐
│    Tools     │  │    Memory     │  │ Triggers                │
│ Gmail, GCal, │  │ Profile, facts│  │ Cron schedules,         │
│ Tasks, Maps, │  │ contacts,     │  │ webhooks (Gmail push,   │
│ Messaging... │  │ vector search │  │ Calendar watch), events │
└──────────────┘  └───────────────┘  └─────────────────────────┘
        │                 │
┌───────▼─────────────────▼────────────────────────────────────┐
│  Storage: Postgres (data + audit log) · Vector store ·       │
│  Encrypted secrets vault · Queue for background jobs         │
└──────────────────────────────────────────────────────────────┘
```

### Key components
- **Orchestrator**: an LLM agent that plans and calls tools. Every tool call goes through the policy engine.
- **Policy engine**: checks each action against its autonomy level and the guardrails, then allows it, queues it for approval, or blocks it.
- **Triggers**: scheduled jobs (morning brief, weekly review) and real-time events (new email, calendar change).
- **Durable workflows**: multi-step processes that can pause for days, e.g. "propose times → wait for reply → book → confirm."
- **Memory layer**: structured profile + contacts in Postgres, plus embeddings for semantic recall.

---

## 8. Suggested Tech Stack

| Layer | Choice |
|---|---|
| Language | TypeScript (Node.js 24) |
| Web app / dashboard | Next.js (App Router) + shadcn/ui + Tailwind |
| AI | Claude (Opus 5.5 for planning, Haiku 4.5 for triage/classification) via AI SDK |
| Agent / workflows | AI SDK tool calling + durable workflow engine (Vercel Workflow / eve) |
| Scheduling | Cron jobs for briefings, webhooks for real-time events |
| Database | Postgres (Neon) + pgvector for memory |
| Queue | Vercel Queues / Upstash for background jobs |
| Auth | Clerk or Auth.js (my login) + per-service OAuth (Google, Microsoft) |
| Notifications | Resend (email), Telegram Bot API / Slack, web push |
| Hosting | Vercel |

---

## 9. Data Model (initial sketch)

- `user_profile`: name, timezone, working hours, tone, preferences
- `integrations`: provider, scopes, encrypted tokens, status
- `policies`: action type → autonomy level, conditions, limits
- `memories`: fact, source, confidence, created/updated, embedding
- `contacts`: name, emails, relationship, importance, last interaction, notes
- `tasks`: title, source, due, priority, status, linked event/email
- `actions`: audit log (type, input, reasoning, status, result, undo info)
- `approvals`: pending actions, expiry, decision, decided_at
- `notifications`: channel, content, priority, sent_at, read_at

---

## 10. Roadmap

### Phase 0: Foundation
- [ ] Project setup, auth, database, deployment
- [ ] Google OAuth (Gmail + Calendar, read-only)
- [ ] Basic agent loop with tool calling
- [ ] Audit log + web dashboard skeleton

### Phase 1: Observer (L0)
- [ ] Morning brief email
- [ ] Inbox triage + thread summaries
- [ ] Unified calendar view
- [ ] Urgent email / meeting-change alerts

### Phase 2: Assistant (L1–L2)
- [ ] Chat interface (Telegram or Slack)
- [ ] Draft email replies → approve to send
- [ ] Create/modify calendar events with approval
- [ ] Task extraction from email
- [ ] Approval queue with one-tap approve/deny

### Phase 3: Delegate (L3)
- [ ] Policy engine with per-action autonomy settings
- [ ] Meeting scheduling negotiation over email
- [ ] Auto-accept/decline based on rules
- [ ] Focus-time protection and auto-rescheduling
- [ ] Long-term memory + contact graph

### Phase 4: Twin (L4 + Proactive)
- [ ] Learns my writing style and preferences from feedback
- [ ] Proactive suggestions and pattern detection
- [ ] More integrations (Notion, Canvas, GitHub, finance)
- [ ] Voice interface
- [ ] Weekly review + goal tracking

---

## 11. Extra Ideas / Backlog

- **"Ask my twin"**: let others (with permission) ask my twin simple questions like "Is Teoman free Thursday?"
- **Delegation contracts**: "Handle everything about my apartment move this month."
- **Simulation mode**: the agent runs in shadow mode and logs what it *would* have done, so I can check it before giving it real autonomy.
- **Confidence scores**: the agent reports how sure it is, and low confidence moves the action up to approval.
- **Personal API**: expose my twin as an MCP server so other AI tools can use my context.
- **Energy-aware scheduling**: put deep work in my most productive hours.
- **Life log**: a searchable timeline of meetings, emails, decisions, and notes.
- **Travel mode**: automatic timezone handling, itinerary tracking, check-in reminders.
- **Birthday & relationship CRM**: reminders plus gift ideas based on notes.
- **Learning companion**: tracks courses and reading and creates spaced-repetition reminders.
- **Multi-agent setup**: specialized sub-agents (Inbox Agent, Calendar Agent, Research Agent) coordinated by the main twin.

---

## 12. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Agent sends a wrong or embarrassing email | Start at L2, rate limits, undo-send window, tone review |
| Prompt injection via incoming email | Treat external content as data, require approval for actions triggered by outside content |
| Token/credential leak | Encrypted vault, minimal scopes, tokens never sent to the LLM |
| Over-notification / noise | Priority scoring, digest batching, feedback loop ("less like this") |
| Hallucinated facts or events | Base every claim on tool results, cite sources in summaries |
| Cost of LLM calls | Small models for triage, cache results, batch background work |
| Loss of trust | Full transparency log, easy undo, kill switch |

---

## 13. Open Questions

- Which channel should be the main one for talking to the twin: Telegram, Slack, iMessage, or the web?
- Which calendars and email accounts go in the first version (personal, school, both)?
- How much history should the agent ingest at the start (e.g. the last 6 months of email)?
- Should the twin ever speak *as* me to others, or always as "Teoman's assistant"?
- Hosting: fully cloud, or a local/self-hosted option for sensitive data?
- What's the monthly budget for LLM and API usage?

---

## 14. Success Metrics

- Hours saved per week (estimated from automated actions)
- Share of the inbox handled without my involvement
- Approval rate of L2 drafts (target >90% before promoting to L3)
- Number of missed deadlines or double-bookings (target: zero)
- Undo rate of autonomous actions (target <2%)
- My weekly trust/satisfaction rating (1–5)
