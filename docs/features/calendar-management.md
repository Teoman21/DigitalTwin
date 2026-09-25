# Feature: Calendar Management

> Spec reference: `DIGITAL_TWIN.md` §4.3, §5.2 (Calendar), §7
> Branch: `feature/calendar-management`

The twin owns my time: one merged view of every calendar, meeting scheduling for me, protected focus and personal time, and meeting prep and follow-up.

---

## 1. Goals

- A single, accurate, merged calendar (personal, school, work).
- Schedule meetings for me without the back-and-forth.
- Protect focus, gym, meals, and sleep automatically.
- Catch conflicts before they happen and suggest fixes.
- Walk into every meeting prepared, and walk out with follow-ups handled.

**Non-goals (for now):** managing other people's calendars, room booking, team scheduling polls.

---

## 2. Scope

### MVP (Phase 1–2)
- Read Google Calendar(s) → unified view (L0).
- Conflict detection + alerts.
- Natural-language event creation → approval (L2).
- Create/modify events with approval.

### Later (Phase 3)
- Meeting scheduling negotiation over email (durable workflow).
- Rule-based auto-accept/decline (L3).
- Focus-time protection + auto-rescheduling.
- Travel/buffer time insertion.
- Meeting prep briefs and post-meeting follow-ups.
- Outlook + Apple (CalDAV).

---

## 3. User Stories

- *As me*, I say "Lunch with Alex next Tuesday near campus" and get a draft event with a time that fits both my schedule and lunch hours.
- *As me*, someone emails "can we meet next week?" and the twin replies with 3 slots, waits, books the one they choose, and tells me.
- *As me*, when a new invite overlaps my gym block, the twin suggests: "Decline, or move gym to 7pm?"
- *As me*, 15 minutes before a meeting I get a prep card: who's attending, our last emails, open action items, and an agenda.
- *As me*, my Tuesday/Thursday mornings stay blocked for deep work unless I override it.

---

## 4. Architecture

```
Google Calendar ──(events.watch push channels)──▶ /api/webhooks/gcal
                                                     │
                                                     ▼
                                       Sync worker (syncToken incremental)
                                                     │
                                  ┌──────────────────┼───────────────────────┐
                                  ▼                  ▼                       ▼
                          Unified event store   Conflict detector      Change detector
                          (normalized, tz-safe) (overlaps, buffers,    (moved/cancelled
                                                 protected blocks)      → notifications)
                                  │
         ┌────────────────────────┼──────────────────────────────┐
         ▼                        ▼                              ▼
  Availability engine     Scheduling workflows            Meeting intelligence
  (free/busy + prefs      (propose → wait → book;         (prep brief, post-meeting
   + constraints)          durable, can pause days)        follow-ups)
         │                        │
         └──────────▶ Policy engine ──▶ Approval queue ──▶ Calendar write API
```

### Components
- **Sync worker**: per calendar, initial full sync (window: −30 / +180 days), then incremental with `syncToken`. Handle `410 Gone` by doing a full resync. Push channels expire, so renew them via cron.
- **Unified event store**: a normalized event model across providers. Store times in UTC plus the original timezone. Expand recurring events into instances for a rolling window.
- **Availability engine** (pure function, well tested):
  - Inputs: busy intervals from all calendars, working hours, protected blocks, buffer rules, travel time, meeting preferences (no meetings before 10am, max 4/day, etc.).
  - Output: ranked candidate slots with a score and explanation.
- **Conflict detector**: overlaps, back-to-back in-person events at different locations without enough travel time, protected-block intrusions, overload (hours/day threshold).
- **Scheduling workflow** (durable, Vercel Workflow): 
  1. Parse the request (from email or chat).
  2. Compute slots → draft reply (L2 by default).
  3. **Wait for reply** (can pause for days, with a timeout → nudge).
  4. Parse the chosen slot → create a tentative event → send the invite.
  5. Confirm to me. Clean up held slots.
- **Meeting intelligence**: prep brief uses contacts + email history + docs, and post-meeting follow-up asks for or ingests notes → action items → tasks.

---

## 5. Data Model

```sql
calendars (
  id uuid pk, user_id uuid, provider text, external_id text,
  name text, color text, role text,        -- personal | school | work
  is_primary bool, include_in_availability bool,
  sync_token text, channel_id text, channel_expires_at timestamptz
)

events (
  id uuid pk, user_id uuid, calendar_id uuid, external_id text,
  title text, description text, location text,
  start_at timestamptz, end_at timestamptz, tz text, all_day bool,
  recurrence_rule text, recurring_parent_id uuid,
  attendees jsonb, organizer text, my_response text,
  status text,                -- confirmed | tentative | cancelled
  created_by_agent bool, agent_action_id uuid,
  kind text,                  -- meeting | focus | gym | meal | travel | buffer | personal
  updated_at timestamptz
)

protected_blocks (
  id, user_id, kind, rrule, start_time, end_time,
  flexibility text,           -- hard | movable | soft
  min_duration interval
)

scheduling_requests (
  id uuid, user_id uuid, source text, source_ref text,
  participants jsonb, duration interval, constraints jsonb,
  proposed_slots jsonb, chosen_slot jsonb,
  workflow_run_id text, status text, expires_at timestamptz
)

calendar_rules (             -- auto-accept/decline
  id, user_id, priority int, condition jsonb, action text, autonomy_level text
)
```

---

## 6. OAuth Scopes

| Stage | Scope | Why |
|---|---|---|
| Phase 1 | `calendar.readonly` | Read all calendars |
| Phase 2 | `calendar.events` | Create/modify events (after opt-in) |
| Optional | `calendar.freebusy` | Check availability without reading details |

Microsoft Graph `Calendars.ReadWrite` and CalDAV (Apple, app-specific password) come later.

---

## 7. Agent Tools

| Tool | Default level |
|---|---|
| `listEvents(range, calendars?)` | L0 |
| `findFreeSlots(duration, range, constraints)` | L0 |
| `detectConflicts(range)` | L0 |
| `createEvent(draft)` | L2 (L3 for my own focus/gym blocks) |
| `updateEvent(id, patch)` | L2 |
| `respondToInvite(id, accept\|decline\|tentative, note?)` | L2 → L3 via rules |
| `proposeTimes(requestId)` | L2 |
| `startSchedulingWorkflow(request)` | L2 |
| `prepMeeting(eventId)` | L0 |

Guardrails: no deleting events (cancel only, with undo). No accepting on behalf of others. Agent-created events are always tagged `created_by_agent`.

---

## 8. Scheduling Heuristics (first version)

Slot score = weighted sum of:
- inside working hours (+), my preferred meeting windows (+)
- keeps a focus block ≥ 2h intact (+)
- adjacent to other meetings, so meetings get batched (+)
- fits travel + buffer without squeezing (+)
- late in the day / right before a deadline (−)
- day already heavy (> X meeting hours) (−)

Always propose 3 slots across at least 2 different days. Explain the choice in one line.

---

## 9. UI/UX

- **Calendar screen**: day / week / agenda views. Agent-created or agent-changed events have a subtle twin badge and a dashed border until confirmed.
- Drag-and-drop to move. Natural-language bar at the top ("coffee with Jordan Fri afternoon").
- Protected blocks shown as soft hatched areas.
- Conflicts show as a red edge with a "Fix" button that opens suggested resolutions.
- **Meeting prep card**: attendees (with relationship notes), last 3 emails, open tasks, suggested agenda, links.
- Scheduling request tracker: "Waiting on Sam (sent 2 days ago) · Nudge / Cancel".

---

## 10. Edge Cases to Test

- Timezones + DST changes, traveling across timezones.
- All-day events and multi-day events.
- Recurring events with exceptions (one instance moved or cancelled).
- Declined events that still appear in the feed.
- Events on shared/subscribed calendars I can't edit.
- Two webhooks racing for the same event (use version/etag checks).

---

## 11. Tech Notes

- Keep the availability engine as a pure TypeScript module with thorough unit tests (property-based tests for interval math).
- `rrule` library for recurrence expansion. `Temporal` / `date-fns-tz` for timezone-safe math.
- Google Maps Routes API for travel time (cache per origin/destination/hour).
- Use ETags / `If-Match` on updates to avoid overwriting changes I made at the same time.
- The scheduling workflow uses Vercel Workflow `sleep` / wait-for-event hooks, and the email reply webhook resumes it.

---

## 12. Ideas

- Energy-aware scheduling: learn my productive hours, put deep work there.
- "Defrag my week": propose moving meetings to create bigger focus blocks.
- Auto-decline with a kind, custom note based on rules.
- Shareable "book me" link powered by the availability engine.
- Weekly meeting-load report in the weekly review.

---

## 13. Open Questions

- Which calendars count toward availability (does school count for work meetings)?
- Should scheduling replies come from my address or from "Teoman's assistant"?
- Default buffer between meetings: 0, 5, or 10 minutes?
- How strict are protected blocks by default (hard vs. movable)?

---

## 14. Metrics

- Double-bookings (target 0).
- Median time to schedule a meeting (request → booked).
- Focus hours per week protected.
- % of invites handled by rules without me.

---

## 15. Tasks

- [ ] Google OAuth `calendar.readonly`, list calendars
- [ ] Full + incremental sync, push channels + renewal
- [ ] Unified event model with recurrence expansion
- [ ] Availability engine + unit tests
- [ ] Conflict detector → notifications
- [ ] Calendar UI (day/week/agenda)
- [ ] NL event creation → approval (`calendar.events`)
- [ ] Protected blocks + auto-blocking
- [ ] Scheduling negotiation workflow
- [ ] Auto accept/decline rules
- [ ] Meeting prep + post-meeting follow-ups
