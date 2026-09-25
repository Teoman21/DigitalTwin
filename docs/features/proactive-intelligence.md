# Feature: Proactive Intelligence

> Spec reference: `DIGITAL_TWIN.md` §4.8, §12 (Extra Ideas)
> Branch: `feature/proactive-intelligence`

The twin noticing things before I ask: patterns in my behavior, relationships going quiet, overloaded weeks, and opportunities that match my interests.

---

## 1. Goals

- Spot recurring patterns and turn them into helpful suggestions or rules.
- Keep important relationships warm with gentle reminders.
- Warn me early about overload and burnout risk.
- Surface relevant opportunities (events, deadlines, openings).
- Be **helpful, not naggy**: few, high-quality suggestions that I can easily dismiss.

**Non-goals:** acting on these insights automatically. Proactive intelligence *suggests* (L1), and actions go through the normal policy engine.

---

## 2. Scope

### MVP (Phase 4)
- Insight engine running daily/weekly jobs.
- 3 detectors: overload, relationship gaps, recurring reschedules.
- Suggestions delivered through the morning brief / weekly review + chat.
- Feedback ("useful" / "not useful" / "never suggest this").

### Later
- Opportunity surfacing (events, job postings, deadlines matching interests).
- Energy-aware scheduling suggestions.
- Learned writing-style and preference refinement from feedback.
- Anomaly detection (unusual spending, unusual email from a known contact → possible phishing).

---

## 3. User Stories

- *As me*, the twin notices I moved 5 of my last 6 Friday meetings and asks: "Want me to block Friday afternoons?"
- *As me*, I get "You haven't talked to Mom in 2 weeks. Call tonight? You're free after 7."
- *As me*, on Sunday: "Next week has 28 hours of meetings. Here are 4 optional ones you could decline."
- *As me*, "A career fair for your field is on Oct 8, and you're free. Add it?"
- *As me*, I dismiss "exercise reminders" once with "never", and they stop for good.

---

## 4. Architecture

```
  Data (read-only)                   Insight Engine                          Delivery
┌──────────────────┐   ┌──────────────────────────────────────────┐   ┌─────────────────┐
│ Events history   │   │ Scheduled detectors (cron / weekly)      │   │ Morning brief   │
│ Email metadata   │──▶│  ├─ OverloadDetector                     │──▶│ Weekly review   │
│ Tasks & goals    │   │  ├─ RelationshipGapDetector              │   │ Chat message    │
│ Contacts/memory  │   │  ├─ RecurringBehaviorDetector            │   │ Home "Insights" │
│ Action log       │   │  ├─ OpportunityDetector                  │   └─────────────────┘
│ Feedback history │   │  └─ AnomalyDetector                      │            │
└──────────────────┘   │ Candidate insights → scorer → budget     │            ▼
                       │ LLM phrases the suggestion (grounded)    │     Accept → creates a
                       │ Cooldowns / dedupe / "never again" rules │     proposed action/rule
                       └──────────────────────────────────────────┘     (policy engine)
```

### Detector pattern
Each detector is a small module:
```ts
interface Detector {
  id: string;                       // 'overload.weekly'
  schedule: 'daily' | 'weekly' | 'on_event';
  detect(ctx): Promise<InsightCandidate[]>;   // deterministic stats first
}

type InsightCandidate = {
  detectorId: string;
  key: string;                      // dedupe key, e.g. 'rel_gap:contact_123'
  evidence: Evidence[];             // concrete data points (event ids, counts, dates)
  suggestedAction?: ProposedAction; // e.g. create protected block, draft message
  impact: number;                   // 0..1
  confidence: number;               // 0..1
};
```

- **Stats first, LLM second**: detectors compute facts with code (counts, gaps, hours). The LLM only writes the friendly wording and must reference the evidence, so it can't invent patterns.
- **Attention budget**: at most N proactive suggestions per day (e.g. 2) and per week (e.g. 7). Ranked by `impact × confidence × novelty`.
- **Cooldowns**: the same insight key isn't shown again for X days after dismissal. "Never" means permanently muted.

---

## 5. Initial Detectors

| Detector | Signal | Suggestion |
|---|---|---|
| **Overload** | Meeting hours next week > threshold, or < 2 focus hours/day | List optional/declinable meetings, propose focus blocks |
| **Relationship gap** | Days since last interaction > per-contact cadence (learned or set) | Nudge + free slot + draft message |
| **Recurring reschedule** | Same kind of event moved ≥ k times in a pattern (weekday/time) | Create a rule / protected block |
| **Deadline cluster** | ≥ 3 hard deadlines in a 3-day window | Start earlier: propose time blocks now |
| **Unanswered important** | VIP thread with no reply > N days | Draft reply / follow-up |
| **Opportunity** (later) | Event/job/deadline matching interests + free time | Add to calendar / save |
| **Anomaly** (later) | Known contact emailing from a new domain, urgent money requests | Phishing warning |

---

## 6. Data Model

```sql
insights (
  id uuid pk, user_id uuid, detector_id text, key text,
  title text, body text, evidence jsonb,
  suggested_action jsonb, impact real, confidence real,
  status text,             -- candidate | shown | accepted | dismissed | expired
  shown_at timestamptz, responded_at timestamptz, channel text
)

insight_feedback (
  id, user_id, insight_id, detector_id,
  rating text,             -- useful | not_useful | never
  note text, created_at
)

insight_mutes (user_id, detector_id, key_pattern, until timestamptz)

relationship_cadence (user_id, contact_id, target_days int, source text)   -- set | learned
interest_profile (user_id, topics jsonb, updated_at)                        -- for opportunities
```

---

## 7. Agent Tools

| Tool | Default level |
|---|---|
| `listInsights(status?)` | L0 |
| `explainInsight(id)` | L0 |
| `acceptInsight(id)` → creates the proposed action | goes through policy (usually L2) |
| `dismissInsight(id, reason)` | L3 |
| `setRelationshipCadence(contact, days)` | L2 |

---

## 8. Learning from Feedback

- Track accept/dismiss rates per detector. Detectors with low usefulness get a lower weight and a smaller budget automatically.
- Per-contact cadence: learn from actual interaction frequency, and let me override it.
- Writing style + preferences: edits to drafts and corrections feed back into the memory feature (see `feature/memory-knowledge`).
- Monthly "tuning" summary: "I stopped suggesting X because you dismissed it 5 times."

---

## 9. UI/UX

- **Insights** section on Home: max 2 cards, each with a short headline, the evidence ("moved 5 of 6 Friday meetings"), and buttons **Do it / Not now / Never**.
- Weekly review includes a "Patterns I noticed" section.
- Chat delivery for time-sensitive ones ("You're free tonight, call Mom?").
- A "Why am I seeing this?" popover that shows detector + evidence.
- Friendly, non-judgmental tone. Never guilt-tripping ("haven't exercised in 9 days!!" ✗).

---

## 10. Privacy & Safety

- Detectors read metadata where possible (counts, timestamps), not full content.
- Relationship insights are **only for me** and never shared or mentioned to the contact.
- Sensitive inferences (health, mood, finances) are off by default and need explicit opt-in.
- Suggested actions can't bypass the policy engine or guardrails.

---

## 11. Tech Notes

- Detectors run as scheduled background jobs (cron → queue → per-user job).
- Keep the stats in SQL (window functions for gaps and counts) so they're cheap and testable.
- Use a small model (Haiku 4.5) for phrasing. Use a bigger model only for complex weekly-review narratives.
- Snapshot tests: fixed history fixtures → expected insights.
- Opportunity sources (later): event APIs, university event calendars, job boards via RSS/APIs, matched with embeddings against `interest_profile`.

---

## 12. Ideas

- "Life dashboard": monthly trends (meetings, focus, sleep blocks, social time).
- Burnout early warning combining meeting load, late-night email, and skipped gym blocks.
- Birthday + gift-idea reminders from notes.
- Travel-aware insights ("You land at 6pm, so your 7pm dinner is tight").
- Pre-semester planning: import the syllabus, predict crunch weeks, and block time in advance.

---

## 13. Open Questions

- Daily attention budget: 1, 2, or 3 proactive suggestions?
- Which relationships should be tracked by default (family only, or all important contacts)?
- Should opportunity surfacing be opt-in per topic?
- Which channel for proactive nudges: brief only, or also chat?

---

## 14. Metrics

- Insight acceptance rate per detector (target > 40%).
- "Never" rate (should stay low, and a high rate means the detector needs work).
- Meeting hours and focus hours trend after overload suggestions.
- Relationship gaps closed after nudges.

---

## 15. Tasks

- [ ] `Detector` interface + scheduler + insight tables
- [ ] Attention budget + cooldowns + mutes
- [ ] Overload detector
- [ ] Relationship gap detector + cadence learning
- [ ] Recurring reschedule detector → rule proposal
- [ ] Deadline cluster detector
- [ ] Grounded LLM phrasing with evidence
- [ ] Insights UI on Home + weekly review section
- [ ] Feedback loop + detector weighting
- [ ] Opportunity detector (later)
