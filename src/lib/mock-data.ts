// Mock data for building the UI before real integrations exist.
// Replace with database queries as each feature lands.

import type { PriorityTask, TimelineEvent, TwinAction } from "@/lib/types"

export const mockUser = {
  firstName: "Teoman",
  initials: "TK",
  email: "you@example.com",
}

export const mockToday = {
  greeting: "Good morning",
  dateLabel: "Thursday, September 25",
}

export const mockEvents: TimelineEvent[] = [
  { id: "e1", start: "09:00", end: "11:00", title: "Deep work: lab report", kind: "focus", createdByAgent: true },
  { id: "e2", start: "11:30", end: "12:00", title: "Sync with Sam", kind: "meeting", location: "Zoom" },
  { id: "e3", start: "12:30", end: "13:15", title: "Lunch", kind: "meal" },
  { id: "e4", start: "15:00", end: "16:40", title: "CS 5800 Algorithms", kind: "class", location: "Snell Library 108" },
  { id: "e5", start: "18:00", end: "19:00", title: "Gym", kind: "gym" },
]

export const mockApprovals: TwinAction[] = [
  {
    id: "a1",
    kind: "email",
    title: "Reply to Prof. Lee",
    summary: "Confirm Thursday 3pm office hours",
    preview: "Hi Professor Lee,\n\nThursday at 3pm works great for me. See you then!\n\nBest,\nTeoman",
    reasoning:
      "Prof. Lee asked if Thursday 3pm works. You're free then, and you usually confirm office hours quickly.",
    sources: [{ label: "Email: “Office hours this week?”" }, { label: "Calendar: Thu 3pm free" }],
    confidence: 0.92,
    level: "L2",
    status: "pending",
    timeLabel: "8 min ago",
  },
  {
    id: "a2",
    kind: "event",
    title: "Accept “Design review”",
    summary: "Fri 10:00–10:30 · from Alex Chen",
    reasoning: "Alex is on your project team and the slot doesn't conflict with anything.",
    sources: [{ label: "Invite from alex@example.com" }],
    confidence: 0.81,
    level: "L2",
    status: "pending",
    timeLabel: "25 min ago",
  },
  {
    id: "a3",
    kind: "task",
    title: "Add task: send slides to Jordan",
    summary: "Due Monday · found in email",
    reasoning: "Jordan wrote “could you send the slides by Monday?” That reads as a commitment.",
    sources: [{ label: "Email: “Slides for Monday”" }],
    confidence: 0.64,
    level: "L2",
    status: "pending",
    timeLabel: "1 h ago",
  },
]

export const mockPriorities: PriorityTask[] = [
  { id: "t1", title: "Finish lab report", due: "Today", reason: "Hard deadline" },
  { id: "t2", title: "Send slides to Jordan", due: "Mon", reason: "Someone is waiting" },
  { id: "t3", title: "Read chapter 4 for CS 5800", due: "Tue", reason: "Before next lecture" },
]

export const mockRecentActions: TwinAction[] = [
  {
    id: "r1",
    kind: "email",
    title: "Archived 23 newsletters",
    summary: "Kept 2 you usually read",
    reasoning: "Newsletters are set to L4 (fully autonomous).",
    confidence: 0.97,
    level: "L4",
    status: "done",
    timeLabel: "6:02",
  },
  {
    id: "r2",
    kind: "event",
    title: "Blocked 9–11 for deep work",
    summary: "Protected your lab report time",
    reasoning: "The lab report is due today and your morning was open.",
    confidence: 0.88,
    level: "L3",
    status: "done",
    timeLabel: "7:15",
  },
  {
    id: "r3",
    kind: "email",
    title: "Labeled 3 receipts",
    summary: "Amazon, Uber, MBTA",
    reasoning: "Receipts are set to L4.",
    confidence: 0.99,
    level: "L4",
    status: "done",
    timeLabel: "7:40",
  },
]
