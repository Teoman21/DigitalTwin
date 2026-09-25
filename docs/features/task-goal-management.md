# Feature: Task & Goal Management

> Spec reference: `DIGITAL_TWIN.md` §4.4
> Branch: `feature/task-goal-management`

One task list that fills itself from email, calendar, chat, and voice, gets prioritized automatically, and gets time on my calendar. Plus long-term goals with regular check-ins.

---

## 1. Goals

- **Single source of truth** for everything I need to do.
- Capture tasks automatically so I never have to copy them by hand.
- Prioritize by deadline, importance, and effort.
- Turn tasks into calendar time (time blocking).
- Track long-term goals (fitness, learning, projects) with gentle check-ins.
- Never miss a school or work deadline.

**Non-goals (for now):** team project management, Gantt charts.

---

## 2. Scope

### MVP (Phase 2)
- Built-in task store + list UI.
- Task extraction from email (with confirmation).
- Manual capture via chat ("remind me to…").
- Deadline tracking + reminders.

### Later
- Canvas assignments/exams import.
- Auto time-blocking into open slots.
- Goals with check-ins and progress.
- Voice-note capture.
- Two-way sync with Todoist / Notion / Linear.

---

## 3. User Stories

- *As me*, I text the twin "finish lab report by Thursday" and it becomes a task with a due date and an effort estimate.
- *As me*, a professor's email with "submit by Oct 3" creates a suggested task that I confirm with one tap.
- *As me*, every Sunday the twin proposes time blocks for this week's biggest tasks and I approve them all at once.
- *As me*, I set the goal "run 3×/week" and get a friendly check-in on Fridays with my progress.
- *As me*, the morning brief lists the 3 tasks that matter most today.

---

## 4. Architecture

```
 Capture sources                Task Service                         Consumers
┌───────────────┐     ┌─────────────────────────────────┐     ┌────────────────────┐
│ Email extract │     │ Normalize → dedupe → enrich     │     │ Morning brief      │
│ Calendar      │────▶│ (due, effort, project, priority)│────▶│ Time-blocker       │
│ Chat / voice  │     │ Priority engine                 │     │ Dashboard / chat   │
│ Canvas / LMS  │     │ Reminder scheduler              │     │ Weekly review      │
│ Manual (UI)   │     │ Sync adapters (Todoist, Notion) │     │ Goal tracker       │
└───────────────┘     └─────────────────────────────────┘     └────────────────────┘
```

### Components
- **Capture adapters**: each source outputs a `TaskCandidate` with `source`, `source_ref`, raw text, and extracted fields plus confidence.
- **Deduper**: embedding similarity + same source ref → merge instead of duplicate ("send slides" from the email and from the chat are the same task).
- **Enricher** (Haiku 4.5, structured output): due date parsing (relative to the message date and my timezone), effort estimate (S/M/L or minutes), project/area, and whether it's blocking someone.
- **Priority engine**: transparent scoring (see §8).
- **Time-blocker**: uses the calendar availability engine to place tasks as focus blocks, respecting energy windows and protected time. Output is a *proposal*, approved as a batch.
- **Reminder scheduler**: schedules notification events (T−3d, T−1d, T−2h for deadlines), and cancels them when the task is completed.
- **Goal tracker**: goals with a metric and cadence. Pulls evidence from calendar (gym events), Apple Health (later), or manual check-ins.

---

## 5. Data Model

```sql
tasks (
  id uuid pk, user_id uuid,
  title text, notes text,
  source text,                 -- email | calendar | chat | voice | canvas | manual | todoist
  source_ref text,             -- message id, event id, assignment id...
  status text,                 -- suggested | open | scheduled | done | dropped
  due_at timestamptz, due_kind text,   -- hard | soft
  effort_minutes int, importance int,  -- 1..5
  priority_score real, priority_reason jsonb,
  project_id uuid, goal_id uuid,
  blocked_by uuid[], waiting_on text,
  scheduled_event_id uuid,
  embedding vector(1536),
  created_at, completed_at
)

projects (id, user_id, name, area, color, archived)

goals (
  id uuid, user_id uuid, title text, area text,   -- fitness | learning | project | personal
  metric text, target numeric, unit text,
  cadence text,                -- daily | weekly | monthly
  start_date date, end_date date, status text
)

goal_checkins (id, goal_id, period_start date, value numeric, note text, source text, created_at)

task_sync_links (task_id, provider, external_id, last_synced_at, etag)
```

---

## 6. Integrations

| Service | Use | Access |
|---|---|---|
| Built-in | Primary store | – |
| Canvas LMS | Assignments, exams, due dates | API token / OAuth, read-only |
| Todoist | Two-way sync (later) | OAuth |
| Notion | Tasks DB sync (later) | OAuth, only the chosen database |
| Linear / GitHub | Issues assigned to me (later) | OAuth, read-only first |

---

## 7. Agent Tools

| Tool | Default level |
|---|---|
| `listTasks(filter)` | L0 |
| `createTask(task)` | L3 when I asked for it, L2 when extracted from content |
| `updateTask(id, patch)` | L3 |
| `completeTask(id)` | L3 (with undo) |
| `proposeTimeBlocks(range)` | L1/L2 |
| `scheduleTask(id, slot)` | L2 → L3 later |
| `createGoal(goal)` / `logCheckin(goalId, value)` | L2 / L3 |

---

## 8. Priority Scoring

```
urgency    = f(time until due)   -- exponential rise inside 48h; hard deadlines weigh more
importance = user-set, or inferred (sender is VIP, linked to an active goal, blocks someone)
effort     = small tasks get a small boost ("quick wins")
priority   = 0.5·urgency + 0.35·importance + 0.15·quickWin − staleness_penalty
```

Store `priority_reason` so the UI can show "High because: due tomorrow · professor asked".

---

## 9. UI/UX

- **Today** list: max 3–5 focus tasks, with everything else behind "Later".
- Views: Today · Upcoming · By project · Waiting on · Suggested (inbox of AI-captured tasks to confirm).
- Quick add with natural language parsing ("pay rent 1st every month #home").
- Each task shows its source icon and a link back to the email/event.
- Time-block proposal screen: week view with ghost blocks → "Approve all / tweak".
- Goals page: progress rings, streaks, check-in history, with a gentle tone and no guilt-tripping.
- Keyboard: `N` new, `X` complete, `S` schedule, `J/K` navigate.

---

## 10. Tech Notes

- Natural-language date parsing: `chrono-node` for simple cases, LLM for messy ones. Always resolve against the source message's timestamp and my timezone.
- pgvector for dedupe (cosine similarity threshold, tuned with real data).
- Reminders are notification events with idempotency keys `(task_id, offset)`.
- Canvas: poll daily (plus webhooks if available). Map assignments to tasks with `due_kind = hard`.
- Two-way sync: last-write-wins with an `updated_at` per field, and a conflict log.

---

## 11. Ideas

- "What should I do now?": given the time until my next meeting and my energy, pick one task.
- Weekly planning ritual in chat on Sunday evenings.
- Automatically break big tasks into subtasks.
- Spaced-repetition study tasks generated from course material (learning companion).
- "Waiting on" tasks that auto-nudge the other person via the email feature.

---

## 12. Open Questions

- Built-in only at first, or sync with an existing tool I already use from day one?
- Should extracted tasks be auto-confirmed above a confidence threshold?
- What granularity for effort estimates: minutes or S/M/L?
- Which goals to track first?

---

## 13. Metrics

- Missed deadlines (target 0).
- % of tasks captured automatically vs. manually.
- Suggested-task acceptance rate.
- Scheduled tasks actually completed on time.
- Goal check-in consistency.

---

## 14. Tasks

- [ ] `tasks` / `projects` tables + CRUD API
- [ ] Task list UI (Today / Upcoming / Suggested)
- [ ] Chat capture ("remind me to…")
- [ ] Email extraction → suggested tasks
- [ ] Deduper with embeddings
- [ ] Priority engine + reasons
- [ ] Deadline reminders via notification service
- [ ] Canvas import
- [ ] Time-block proposals using the availability engine
- [ ] Goals + check-ins
