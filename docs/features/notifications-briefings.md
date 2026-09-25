# Feature: Notifications & Briefings

> Spec reference: `DIGITAL_TWIN.md` §4.1, §5.5
> Branch: `feature/notifications-briefings`

The twin's main way of keeping me informed. It sends the right information, on the right channel, at the right time, and filters out the rest.

---

## 1. Goals

- Give me an accurate picture of my day in under 5 seconds (morning brief).
- Close the loop at night: what got done, what the twin did, what's pending.
- Interrupt me **only** for things that are actually urgent.
- One notification pipeline used by every other feature (email, calendar, tasks, approvals).

**Non-goals (for now):** building a native mobile app, social/marketing notifications.

---

## 2. Scope

### MVP (Phase 1, L0)
- Morning brief email (HTML), scheduled at a time I set.
- Urgent-email and meeting-change alerts over one push channel (Telegram or web push).
- Quiet hours.
- Notification log in the dashboard.

### Later
- Evening wrap-up and weekly review.
- Leave-now reminders based on live travel time.
- Channel routing by priority (push/SMS / email / digest).
- Actionable notifications (approve/deny from push, email, or chat).
- Feedback loop ("less like this") that tunes priority scoring.

---

## 3. User Stories

- *As me*, I get a morning email at 7:30 with today's meetings, top 3 emails, deadlines, weather, and when to leave for my first in-person event.
- *As me*, when my manager emails "urgent", I get a push within a minute, even though newsletters never ping me.
- *As me*, during quiet hours (23:00–07:00) nothing reaches me unless it's marked critical, and everything else waits for the morning brief.
- *As me*, I can reply "snooze 1h" or tap **Approve** directly from a notification.
- *As me*, I tell the twin "stop alerting me about GitHub stars" and it stops.

---

## 4. Architecture

```
 Producers                     Notification Service                    Channels
┌──────────────┐     ┌──────────────────────────────────────┐     ┌──────────────┐
│ Email triage │     │ 1. Ingest NotificationEvent          │     │ Email (Resend)│
│ Calendar     │────▶│ 2. Score priority (rules + Haiku)    │────▶│ Web push      │
│ Tasks        │     │ 3. Dedupe / collapse                 │     │ Telegram      │
│ Approvals    │     │ 4. Apply quiet hours / DND           │     │ Slack         │
│ Cron (briefs)│     │ 5. Route: now / batch / digest-only  │     │ SMS (Twilio)  │
└──────────────┘     │ 6. Render per channel (templates)    │     └──────────────┘
                     │ 7. Send + record delivery status     │
                     └──────────────────────────────────────┘
```

### Components
- **Event bus / queue**: every feature publishes a `NotificationEvent` to a queue (Vercel Queues / Upstash). Producers never call channels directly.
- **Priority scorer**: deterministic rules first (VIP sender, keywords, meeting in < 2h), then a cheap LLM pass (Haiku 4.5) for ambiguous cases. Output: `critical | high | normal | low`.
- **Router**: maps priority + user settings + time of day to a channel and a delivery mode (`immediate`, `batched` every N min, `digest_only`).
- **Digest builder**: collects `digest_only` items for the next brief.
- **Brief generator**: a scheduled workflow that pulls data from calendar, email, tasks, weather, and maps, asks the LLM to write a short summary, and renders a template.
- **Renderers**: React Email templates for email, Block Kit for Slack, inline keyboards for Telegram, a JSON payload for web push.
- **Delivery tracker**: records sent/delivered/opened/acted, with retries and backoff.

### Brief generation workflow (durable)
1. Cron fires at the user's local brief time (must handle timezone and DST).
2. Fetch in parallel: today's events, triaged inbox (top N), due tasks, weather, travel time to first in-person event.
3. Build a structured `BriefData` object. **Every item keeps a source link.**
4. LLM writes a 2–3 sentence summary on top of the structured data (it must not invent items).
5. Render the HTML email and send it through Resend.
6. Log it to `notifications` and `actions`.

---

## 5. Data Model

```sql
notifications (
  id uuid pk,
  user_id uuid,
  source text,            -- 'email' | 'calendar' | 'task' | 'approval' | 'brief' | ...
  source_ref text,        -- id of the email/event/task
  priority text,          -- critical | high | normal | low
  channel text,           -- push | email | telegram | slack | sms | digest
  delivery_mode text,     -- immediate | batched | digest_only
  title text,
  body text,
  actions jsonb,          -- [{id:'approve', label:'Approve'}, ...]
  dedupe_key text,
  status text,            -- queued | sent | delivered | failed | suppressed
  suppressed_reason text, -- quiet_hours | duplicate | muted
  sent_at timestamptz, read_at timestamptz, acted_at timestamptz,
  created_at timestamptz
)

notification_prefs (
  user_id uuid pk,
  brief_time time, wrapup_time time, weekly_review_dow int,
  quiet_start time, quiet_end time,
  routing jsonb,          -- { critical: ['push','sms'], high: ['push'], normal: ['email'], low: ['digest'] }
  muted_rules jsonb,      -- [{ match: {sender:'*@github.com', kind:'star'}, until: null }]
  timezone text
)

push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
```

---

## 6. Integrations & Scopes

| Service | Use | Notes |
|---|---|---|
| Resend | Brief + alert emails | Verified sending domain, SPF/DKIM/DMARC |
| Web Push (VAPID) | PWA push | Service worker + `push_subscriptions` |
| Telegram Bot API | Chat alerts + inline buttons | `callback_query` for approve/deny |
| Slack | Alternative chat channel | Block Kit, interactive endpoints |
| Twilio | SMS for critical only | Cost cap |
| Weather API | Brief | Any provider with a free tier |
| Google Maps (Routes) | Leave-now + travel time | Cache per origin/destination |

The notification feature itself needs **no OAuth scopes on my accounts**. It only reads data other features already fetched.

---

## 7. Agent Tools

| Tool | Description | Default level |
|---|---|---|
| `notify(event)` | Queue a notification | L3 (it only informs me) |
| `getNotificationPrefs()` | Read settings | L0 |
| `muteRule(match, until?)` | "Less like this" | L2 (confirm) |
| `snooze(notificationId, until)` | Snooze an item | L3 |
| `generateBrief(kind)` | Run the brief on demand | L0 |

---

## 8. Priority Scoring (first version)

```
score = base(source)
      + 40 if sender ∈ VIP contacts
      + 30 if event starts < 2h and changed
      + 25 if deadline < 24h
      + 20 if LLM flags "requires action today"
      - 30 if category ∈ {newsletter, promo, notification-bot}
      - 50 if matches a muted rule
critical ≥ 90 · high ≥ 60 · normal ≥ 30 · else low
```

Log the score breakdown with every notification so the **"Why did I get this?"** button can explain it.

---

## 9. UI/UX

- **Notification settings page** with a live preview timeline ("Tomorrow you'd get: 07:30 brief, ~2 pushes, 18:00 wrap-up").
- Routing matrix (priority × channel) with toggles.
- Quiet-hours slider on a 24h clock.
- **Brief email design**: single column, 600px max, dark-mode friendly (`prefers-color-scheme`), sections: *Today at a glance → Meetings → Needs your reply → Deadlines → What I did for you*. Every item links to the dashboard.
- Actionable push: at most 2 buttons (Approve / Open), with Deny inside the app.
- Undo toast pattern reused from the design system.

---

## 10. Security & Guardrails

- Notification content can include email snippets, so treat it as **untrusted text**: escape HTML and never render remote images from the original email.
- Never put tokens, full email bodies, or sensitive categories (health, finance) in SMS or lock-screen previews. Use redacted previews.
- Signed, expiring action links in emails (`/a/:token`) for approve/deny, single-use, and bound to the user session when possible.
- Rate-limit outgoing notifications per channel to avoid spam loops.

---

## 11. Tech Notes

- `@react-email/components` + Resend for email templates.
- `web-push` library for VAPID on the server, and a service worker in the Next.js PWA.
- Cron: Vercel Cron triggers one job every 5 min that finds users whose brief time falls in that window (timezone-aware), instead of one cron per user.
- Durable workflow for briefs so a failed weather call doesn't kill the whole brief (per-step retries, degrade gracefully).
- Idempotency key per `(user, brief_kind, date)` so a brief is never sent twice.

---

## 12. Ideas

- "Brief as audio": a 60-second spoken version for the commute.
- Adaptive brief time: learn when I actually open it.
- Ask a follow-up by replying to the brief email ("Move my 2pm to Thursday").
- Weekly review with charts (meetings vs. focus time, response times).
- "Nothing important happened" is a valid, reassuring notification.

---

## 13. Open Questions

- Primary push channel for the MVP: Telegram or web push?
- Should SMS exist at all, or is push enough?
- Should the evening wrap-up be email or chat?
- How aggressive should batching be (every 30 min? hourly?)?

---

## 14. Metrics

- Brief open rate, and time-to-open after send.
- Push → action rate (am I acting on alerts, or ignoring them?).
- "Less like this" count per week (should trend down).
- Missed-urgent incidents (target: 0).

---

## 15. Tasks

- [ ] `NotificationEvent` type + queue producer helper
- [ ] `notifications` / `notification_prefs` tables + migrations
- [ ] Priority scorer (rules) + Haiku fallback
- [ ] Router with quiet hours
- [ ] Resend integration + morning brief React Email template
- [ ] Timezone-aware brief cron
- [ ] Web push (VAPID) or Telegram alerts
- [ ] Notification settings page + live preview
- [ ] Signed action links for approve/deny
- [ ] Evening wrap-up + weekly review
