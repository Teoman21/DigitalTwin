# Feature: Interfaces

> Spec reference: `DIGITAL_TWIN.md` §4.7, §5 (UI/UX Design)
> Branch: `feature/interfaces`

All the ways I talk to my twin: the web dashboard, chat apps, email, voice, and mobile push. They look, sound, and behave the same everywhere.

---

## 1. Goals

- A calm, glanceable, beautiful **web dashboard** as the home base.
- Talk to the twin from where I already am (Telegram/Slack, email, voice).
- One-tap approve/deny from any surface.
- **One action model, many renderers**: the same action card on web, chat, push, and email.
- Accessible and fast (WCAG AA, <100ms interactions).

---

## 2. Scope

### MVP (Phase 0–2)
- Web dashboard: Home/Today, Chat, Approvals, Activity Log, Settings, Integrations.
- Design system (shadcn/ui + Tailwind theme + ActionCard).
- One chat channel (Telegram **or** Slack) with inline buttons.
- PWA with web push.

### Later
- Email-as-interface (reply to the twin's emails with instructions).
- Voice commands + voice-note capture.
- Command palette with agent actions.
- WhatsApp / SMS / Discord.
- Native mobile app (only if the PWA isn't enough).

---

## 3. User Stories

- *As me*, I open the dashboard in the morning and understand my day in 5 seconds.
- *As me*, I message the twin on Telegram "move my 3pm to tomorrow" and get a card with **Approve / Edit**.
- *As me*, I reply "yes, book it" to the twin's email and it books.
- *As me*, I press ⌘K anywhere and type "find 30 min with Alex next week".
- *As me*, I record a voice note while walking and it becomes tasks and memories.

---

## 4. Architecture

```
                ┌────────────────────── Channel Adapters ──────────────────────┐
 Web (Next.js) ─┤ Web chat (AI SDK UI, streaming)                              │
 Telegram ──────┤ Telegram webhook → normalize                                 │
 Slack ─────────┤ Slack events + interactivity → normalize                     ├──▶ Conversation Service
 Email ─────────┤ Inbound email (Resend inbound / Gmail label) → normalize     │     (threads, messages,
 Voice ─────────┤ Audio → speech-to-text → normalize                           │      identity, context)
 Push ──────────┤ Push action clicks → approval API                            │            │
                └──────────────────────────────────────────────────────────────┘            ▼
                                                                                   Agent Orchestrator
                                                                                           │
                ┌──────────────────── Renderers (outbound) ─────────────────────┐          │
                │ UIMessage parts → React components (web)                      │◀─────────┘
                │ → Telegram text + inline keyboard                             │
                │ → Slack Block Kit                                             │
                │ → HTML email (React Email)                                    │
                │ → Push payload (title, body, 2 actions)                       │
                └───────────────────────────────────────────────────────────────┘
```

### Key design decisions
- **Channel-agnostic core**: adapters turn every inbound message into `{userId, channel, threadId, text, attachments, replyTo}`. The agent never knows platform details.
- **Structured outputs, not text**: the agent returns typed parts (`text`, `action_card`, `event_card`, `email_draft`, `task_list`, `progress`) and each channel renders them natively.
- **Identity binding**: each chat account is linked to my user via a one-time code from the dashboard. Messages from unlinked accounts are ignored (important security boundary).
- **Consider Vercel Chat SDK** for multi-platform bots (Slack, Telegram, etc.) with one codebase.

---

## 5. Web Dashboard

### Routes (Next.js App Router)
```
/                    Home / Today
/chat                Chat with Twin (+ /chat/[threadId])
/approvals           Approvals Inbox
/calendar            Calendar (day/week/agenda)
/inbox               Triaged email
/tasks               Tasks & goals
/activity            Activity log
/memory              About Me / memory editor
/settings/autonomy   Autonomy matrix
/settings/notifications
/settings/integrations
/onboarding          Guided setup
```

### Home / Today layout
```
┌────────────────────────────────────────────────────────────────┐
│ Good morning, Teoman · Thu Sep 25        [⌘K]   [Kill switch] │
├───────────────────────────────┬────────────────────────────────┤
│ TODAY (timeline)              │ NEEDS YOU (3)                  │
│ 09:00 ▮ Deep work             │ ┌ Reply to Prof. Lee   [A][D]┐ │
│ 11:00 ▮ Sync with Sam         │ └────────────────────────────┘ │
│ 13:00 ▮ Lunch                 │ ┌ Accept "Design review"[A][D]┐│
│ 15:00 ▮ CS 5800 lecture       │ └────────────────────────────┘ │
├───────────────────────────────┼────────────────────────────────┤
│ TOP PRIORITIES                │ WHAT I DID FOR YOU             │
│ ☐ Lab report (due Thu)        │ ✓ Archived 23 newsletters      │
│ ☐ Send slides to Alex         │ ✓ Declined 1 conflict · Undo   │
└───────────────────────────────┴────────────────────────────────┘
```

### Chat with Twin
- AI SDK `useChat` with streaming. Tool calls render as **rich cards** inside the conversation, with progress lines ("Checking your calendar… Found 3 slots…").
- Messages persist per thread. The same thread continues across channels when possible.
- Attach files, voice notes, and screenshots.

---

## 6. Design System

- **shadcn/ui + Tailwind** with custom tokens: color (neutral base + one accent + semantic success/warn/danger + "agent" color), typography scale, spacing, radius, motion durations/easing.
- Light and dark mode from day one. `prefers-reduced-motion` respected.
- Core components:
  - `ActionCard` (icon, summary, details, preview/diff, reasoning, confidence, actions)
  - `EventCard`, `EmailDraftCard`, `TaskRow`, `MemoryCard`
  - `UndoToast`, `WhyPopover`, `ConfidenceDot`, `AgentBadge`
  - `CommandPalette` (cmdk)
  - Empty/loading/error states for every list
- Storybook for components. Visual regression tests later.

---

## 7. Chat Channels

| Channel | Inbound | Outbound | Approve/deny |
|---|---|---|---|
| Telegram | Bot webhook | Markdown + inline keyboard | `callback_query` → approval API |
| Slack | Events API (DM) | Block Kit | Interactivity endpoint |
| Email | Reply to twin address | HTML email | Signed links + "Yes/No" reply parsing |
| SMS (later) | Twilio webhook | Plain text | "Reply 1 to approve" |
| WhatsApp (later) | Business API | Template messages | Buttons |

Security: verify webhook signatures (Slack signing secret, Telegram secret token header, Twilio signature). Replay protection. Rate limits per sender.

---

## 8. Voice

- Push-to-talk in the PWA + upload voice notes from chat apps.
- Pipeline: audio → speech-to-text → normalized text → agent. Store transcripts, and only keep audio if I choose to.
- Voice notes are processed as capture: extract tasks, memories, events → suggested items.
- Later: spoken responses (TTS) for the audio brief.

---

## 9. PWA & Push

- Installable manifest, offline shell for Home/Approvals (cached last state).
- Service worker handles push events and notification action buttons (Approve / Open).
- Approve from a push notification requires a fresh session token, and high-risk actions require opening the app.

---

## 10. Accessibility & Performance

- WCAG AA contrast, full keyboard navigation, visible focus rings, ARIA labels on icon buttons, screen-reader announcements for streaming updates (polite live region).
- Targets: LCP < 2s, INP < 100ms, CLS < 0.1.
- React Server Components for data-heavy pages, optimistic UI for approvals/undo, streaming for chat.
- Keyboard map: `⌘K` palette, `A` approve, `D` deny, `E` edit, `J/K` next/prev, `G then H/C/A` go to Home/Calendar/Approvals, `?` shortcuts help.

---

## 11. Onboarding Flow

1. Welcome, then a short explanation of the twin and the autonomy levels.
2. Connect Google (read-only first).
3. Working hours, timezone, and brief time.
4. Choose a chat channel and link it with a one-time code.
5. Choose starting autonomy (everything L0–L2, simulation mode on).
6. See a live preview of tomorrow's morning brief.

---

## 12. Tech Notes

- Next.js App Router, TypeScript, shadcn/ui, Tailwind, AI SDK UI (`useChat`), cmdk.
- Auth: Clerk or Auth.js for my login. Chat accounts linked via `channel_identities` table.
- Webhook routes are fast: verify → enqueue → 200. Processing happens in background jobs.
- A shared `renderers/` package: one action model, with per-channel output functions and snapshot tests.

```sql
channel_identities (id, user_id, channel, external_user_id, linked_at, verified bool)
conversations (id, user_id, channel, external_thread_id, created_at)
messages (id, conversation_id, role, parts jsonb, created_at)
```

---

## 13. Ideas

- Menu-bar / desktop widget showing the next event + pending approvals.
- Apple Watch / widget-style glance view (via PWA widgets later).
- "Focus mode" dashboard that hides everything except the current task.
- Shareable "Ask my twin" public page with a very limited scope.
- Themes: let the dashboard's accent color follow the time of day.

---

## 14. Open Questions

- Primary chat channel: Telegram, Slack, iMessage, or web only?
- Speech-to-text provider for voice?
- Is the PWA enough on iOS for push, or is a native app needed eventually?
- Should the twin have its own email address (e.g. twin@mydomain) for email-as-interface?

---

## 15. Metrics

- Daily active use of the dashboard (by me).
- % of approvals made from chat/push vs. web.
- Median time from notification to decision.
- Core Web Vitals.
- Friction log entries per week (should go down).

---

## 16. Tasks

- [ ] Next.js app shell, auth, layout, navigation
- [ ] Theme tokens + dark mode + core shadcn components
- [ ] `ActionCard` + Storybook
- [ ] Home / Today page
- [ ] Chat page with streaming + tool cards
- [ ] Approvals Inbox + keyboard shortcuts
- [ ] Activity log page
- [ ] Settings: autonomy, notifications, integrations
- [ ] Telegram or Slack adapter + account linking
- [ ] PWA manifest + service worker + web push
- [ ] Command palette
- [ ] Email-as-interface
- [ ] Voice capture
- [ ] Onboarding flow
