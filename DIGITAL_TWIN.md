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

### 4.9 Job Application Agent (on-demand)
Applies to jobs for me, **but only when I trigger it**. It never runs job applications on its own.

**How I trigger it:**
- Paste a job link: "Apply to this."
- Batch mode: "Find and apply to 10 new-grad software engineering roles in Boston posted this week."
- From a saved search or watchlist: "Apply to the ones I starred."
- From the dashboard, chat, or (later) the mobile app.

**What it does:**
1. **Find & filter**: searches job boards and company career pages that match my criteria (role, location, remote/on-site, salary, visa sponsorship, company size) and skips jobs I've already applied to.
2. **Fit check**: scores each job against my profile and explains the match ("Strong fit: React, Node, co-op experience. Gap: no Go experience").
3. **Tailor materials**:
   - Tailors my resume for the role by reordering and emphasizing real experience. It **never makes up** skills or experience.
   - Writes a custom cover letter in my voice.
   - Prepares answers to common questions ("Why this company?", work authorization, availability).
4. **Fill out the application**: completes forms on common application platforms (Greenhouse, Lever, Workday, Ashby, etc.) using my stored profile, then uploads the tailored resume and cover letter.
5. **Review before submit (default)**: shows me a preview of every application (filled fields, resume, cover letter, answers) and waits for approval. I can set trusted setups to submit automatically only inside a batch I started.
6. **Handle blockers**: when it hits CAPTCHAs, logins, assessments, or unusual questions, it pauses and asks me instead of guessing.
7. **Track everything**: logs each application in a job tracker (company, role, date, materials used, status, link).

**After applying:**
- Watches my inbox for replies (interview invites, rejections, assessments) and updates the tracker automatically.
- Schedules interviews on my calendar (links to 4.3) and prepares an interview-prep brief (company research, role details, likely questions).
- Suggests follow-ups ("No response from Company X in 2 weeks. Send a follow-up to the recruiter?").
- Weekly job-search summary: applications sent, response rate, interviews, and which resume versions work best.

**Job profile (stored once, reused everywhere):**
- Master resume(s), portfolio, GitHub, LinkedIn
- Work authorization, visa status, relocation, salary expectations, start date
- Standard answers library, which I can edit and which improves over time
- Preferences: target roles, companies to prioritize or avoid, deal-breakers

**Guardrails:**
- Only runs when I trigger it. There is no background mass-applying.
- Only truthful information from my profile. Uncertain answers get flagged for me.
- Respects each site's terms of service. Uses official APIs or apply links where possible and avoids platforms that forbid automation.
- Daily limit on applications, so I choose quality over spam.
- Sensitive answers (demographic/EEO questions, salary, legal attestations) always need my explicit input.

---

## 5. UI/UX Design

A great UI/UX is a **core requirement**, not something polished at the end. People trust an agent that acts on their behalf only if what it does is easy to see, understand, and control.

### 5.1 Design Goals
- **Calm, not noisy**: show what matters now and hide everything else. No dashboard overload.
- **Glanceable**: I should understand my day and the agent's status in under 5 seconds.
- **Trust through transparency**: every agent action is visible, explained, and easy to undo.
- **Fast**: key actions (approve, deny, undo, ask) in one tap or one keystroke.
- **Consistent everywhere**: the same concepts, wording, and look on web, mobile, chat, and email.
- **Beautiful and modern**: clean typography, generous spacing, subtle motion, and good light and dark modes.

### 5.2 Key Screens
| Screen | Purpose |
|---|---|
| **Home / Today** | Timeline of today's events, top priorities, pending approvals, and a short "what I did for you" summary. |
| **Chat with Twin** | Main conversational interface. Shows tool actions as rich cards (events, email drafts, tasks) inside the chat, not as plain text. |
| **Approvals Inbox** | Queue of L2 actions. Each card shows what will happen, why, and a preview or diff, with Approve / Edit / Deny buttons. Swipe gestures on mobile. |
| **Calendar** | Day, week, and agenda views with agent-created or agent-changed events marked visually. Drag-and-drop, and natural-language event creation. |
| **Inbox View** | Triaged email grouped by category, with AI summaries and suggested replies inline. |
| **Activity Log** | Timeline of everything the agent did: filters, reasoning ("why did you do this?"), and undo. |
| **Autonomy Settings** | A clear table of action type × autonomy level (L0–L4) with sliders or toggles, plus plain-language explanations. |
| **Memory / "About Me"** | View, edit, and delete what the twin knows about me, grouped by topic. |
| **Integrations** | Connected accounts, granted scopes, health status, and one-click revoke. |
| **Job Hunt** | Job tracker board (Found → Applied → Interview → Offer), a "Apply to this" input, a per-application review screen, and resume/cover letter versions. |
| **Command Palette (⌘K)** | Jump anywhere or tell the twin to do anything from any screen. |

### 5.3 Interaction Patterns
- **Action cards**: a single reusable component for every proposed or completed action (email, event, task, payment) with a consistent layout: icon, summary, details, actions.
- **Undo toasts**: "Declined 'Sync with Sam' · Undo" appears after every L3 action.
- **Explain button**: every agent decision has a "Why?" that shows its reasoning and sources.
- **Confidence indicators**: subtle visual cues when the agent is unsure.
- **Streaming responses**: the agent's replies and tool progress appear live ("Checking your calendar… Found 3 slots…").
- **Optimistic UI**: changes show up immediately, with rollback if they fail.
- **Keyboard-first on desktop**: shortcuts for approve (A), deny (D), next (J/K), and the command palette.
- **Empty and loading states**: helpful and friendly, never blank.

### 5.4 Onboarding
- A guided, conversational setup: connect accounts → set working hours and preferences → choose autonomy levels → see the first morning brief.
- Start in **simulation mode** so I can see what the agent *would* do before it acts.
- Build trust step by step: the UI suggests "You've approved 20 of these. Let the twin handle them automatically?"

### 5.5 Notifications UX
- Rich, actionable notifications: approve or deny directly from push, email, or chat without opening the app.
- Well-designed HTML emails for briefings (readable on mobile, dark-mode friendly, scannable sections).
- Notification settings with a live preview of what I'll get and when.

### 5.6 Platforms
- **Web** (primary): responsive, desktop-first dashboard.
- **Mobile**: PWA first (installable, push notifications), native app later if needed.
- **Chat** (Telegram/Slack): inline buttons and cards matching the web action cards.

### 5.7 Future: Native Mobile App
If the project keeps growing, a dedicated **iOS/Android app** is a likely next step. The phone is where a personal assistant is most useful.
- **Tech option:** React Native / Expo, so TypeScript, types, and API clients can be shared with the web app.
- **Mobile-only features:**
  - Native push with actionable buttons (approve/deny from the lock screen)
  - Home-screen and lock-screen widgets (today's agenda, next meeting, pending approvals)
  - Voice assistant integration (Siri Shortcuts / Google Assistant): "Hey Siri, ask my twin what's next"
  - Location-aware reminders ("leave now" alerts, errands near me)
  - Quick capture: voice notes, photos of documents or receipts, share-sheet ("send to twin")
  - Apple Health / Google Fit and on-device calendar/contacts access
  - Biometric (Face ID / fingerprint) confirmation for sensitive actions
  - Offline mode with sync
- **What to do now so this is easy later:**
  - Keep all logic in a backend API (no business logic locked inside the web UI).
  - Use a clean, versioned API (REST/tRPC) that any client can call.
  - Keep design tokens and components platform-agnostic so the look carries over.
  - Build the web app mobile-responsive and PWA-ready from day one.

### 5.8 Design System & Quality
- Built on **shadcn/ui + Tailwind** with a custom theme (colors, typography, spacing, motion tokens).
- Accessibility: WCAG AA contrast, full keyboard navigation, screen-reader labels, reduced-motion support.
- Performance targets: pages feel instant (<100ms interactions, good Core Web Vitals).
- Design in Figma (or directly in code) before building major screens. Keep a component library and storybook.
- Regular usability check-ins: use the app daily myself and log friction points.

---

## 6. Integrations

| Category | Services (initial → later) |
|---|---|
| Email | Gmail → Outlook |
| Calendar | Google Calendar → Outlook, Apple Calendar (CalDAV) |
| Messaging | Telegram / Slack → WhatsApp, SMS (Twilio), Discord |
| Tasks | Built-in → Todoist, Notion, Linear |
| Docs & Notes | Google Drive, Notion |
| School / Work | Canvas, GitHub |
| Jobs | Company career pages (Greenhouse, Lever, Ashby, Workday), job-board APIs, NUworks / Handshake, LinkedIn (manual links only) |
| Location & Travel | Google Maps (travel time), flight status APIs |
| Finance *(later, read-only first)* | Plaid, bank notifications |
| Health *(optional)* | Apple Health / Google Fit |

---

## 7. Authorization & Security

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

## 8. High-Level Architecture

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

## 9. Suggested Tech Stack

| Layer | Choice |
|---|---|
| Language | TypeScript (Node.js 24) |
| Web app / dashboard | Next.js (App Router) + shadcn/ui + Tailwind |
| AI | Claude (Opus 5.5 for planning, Haiku 4.5 for triage/classification) via AI SDK |
| Agent / workflows | AI SDK tool calling + durable workflow engine (Vercel Workflow / eve) |
| Scheduling | Cron jobs for briefings, webhooks for real-time events |
| Database | Postgres (Neon) + pgvector for memory |
| Queue | Vercel Queues / Upstash for background jobs |
| Browser automation | Playwright in an isolated sandbox (Vercel Sandbox) for filling application forms |
| Documents | Resume/cover letter generation to PDF, stored in private Blob storage |
| Auth | Clerk or Auth.js (my login) + per-service OAuth (Google, Microsoft) |
| Notifications | Resend (email), Telegram Bot API / Slack, web push |
| Hosting | Vercel |

---

## 10. Data Model (initial sketch)

- `user_profile`: name, timezone, working hours, tone, preferences
- `integrations`: provider, scopes, encrypted tokens, status
- `policies`: action type → autonomy level, conditions, limits
- `memories`: fact, source, confidence, created/updated, embedding
- `contacts`: name, emails, relationship, importance, last interaction, notes
- `tasks`: title, source, due, priority, status, linked event/email
- `actions`: audit log (type, input, reasoning, status, result, undo info)
- `approvals`: pending actions, expiry, decision, decided_at
- `notifications`: channel, content, priority, sent_at, read_at
- `job_profile`: resumes, links, work authorization, preferences, standard answers
- `job_postings`: source, company, title, location, url, fit score, status (found/starred/skipped)
- `job_applications`: posting, resume/cover letter versions, answers submitted, applied_at, status (applied/interview/offer/rejected), linked emails and events

---

## 11. Roadmap

### Phase 0: Foundation
- [ ] Project setup, auth, database, deployment
- [ ] Google OAuth (Gmail + Calendar, read-only)
- [ ] Basic agent loop with tool calling
- [ ] Audit log + web dashboard skeleton
- [ ] Design system (theme, typography, action card component) + core layout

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
- [ ] Job Application Agent v1: paste a link → tailored resume + cover letter → form fill → review → submit
- [ ] Job tracker + inbox monitoring for application replies

### Phase 4: Twin (L4 + Proactive)
- [ ] Learns my writing style and preferences from feedback
- [ ] Proactive suggestions and pattern detection
- [ ] More integrations (Notion, Canvas, GitHub, finance)
- [ ] Voice interface
- [ ] Weekly review + goal tracking

### Phase 5: Mobile (if the project keeps going)
- [ ] Native iOS/Android app (React Native / Expo) using the same backend API
- [ ] Actionable push, widgets, voice shortcuts, quick capture
- [ ] Location-aware reminders + biometric confirmation for sensitive actions

---

## 12. Extra Ideas / Backlog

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

## 13. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Agent sends a wrong or embarrassing email | Start at L2, rate limits, undo-send window, tone review |
| Prompt injection via incoming email | Treat external content as data, require approval for actions triggered by outside content |
| Token/credential leak | Encrypted vault, minimal scopes, tokens never sent to the LLM |
| Over-notification / noise | Priority scoring, digest batching, feedback loop ("less like this") |
| Hallucinated facts or events | Base every claim on tool results, cite sources in summaries |
| Cost of LLM calls | Small models for triage, cache results, batch background work |
| Loss of trust | Full transparency log, easy undo, kill switch |
| Job application with wrong or made-up info | Only uses verified profile data, review-before-submit by default, flags uncertain answers |
| Account bans from job sites | Respect terms of service, prefer official apply links/APIs, rate limits, human-in-the-loop for logins/CAPTCHAs |
| Low-quality "spray and pray" applications | Fit scoring, daily caps, tailored materials per job |

---

## 14. Open Questions

- Which channel should be the main one for talking to the twin: Telegram, Slack, iMessage, or the web?
- Which calendars and email accounts go in the first version (personal, school, both)?
- How much history should the agent ingest at the start (e.g. the last 6 months of email)?
- Should the twin ever speak *as* me to others, or always as "Teoman's assistant"?
- Hosting: fully cloud, or a local/self-hosted option for sensitive data?
- What's the monthly budget for LLM and API usage?
- Which job sources come first (company career pages, Handshake/NUworks, specific boards)?
- Should job applications ever submit without a final review, even inside a batch I triggered?

---

## 15. Success Metrics

- Hours saved per week (estimated from automated actions)
- Share of the inbox handled without my involvement
- Approval rate of L2 drafts (target >90% before promoting to L3)
- Number of missed deadlines or double-bookings (target: zero)
- Undo rate of autonomous actions (target <2%)
- My weekly trust/satisfaction rating (1–5)
