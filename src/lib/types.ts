export type AutonomyLevel = "L0" | "L1" | "L2" | "L3" | "L4"

export type ActionKind = "email" | "event" | "task" | "payment" | "memory" | "generic"

export type ActionStatus = "pending" | "approved" | "denied" | "done" | "undone"

export interface ActionSource {
  label: string
  href?: string
}

/** A proposed or completed agent action. Rendered by ActionCard on every surface. */
export interface TwinAction {
  id: string
  kind: ActionKind
  title: string
  summary: string
  /** Preview of what will happen (email body, event change, amount...). */
  preview?: string
  reasoning: string
  sources?: ActionSource[]
  /** 0..1 */
  confidence: number
  level: AutonomyLevel
  status: ActionStatus
  /** Human-readable time, e.g. "8 min ago". */
  timeLabel: string
}

export type EventKind = "meeting" | "focus" | "class" | "gym" | "meal" | "personal"

export interface TimelineEvent {
  id: string
  start: string
  end: string
  title: string
  kind: EventKind
  location?: string
  createdByAgent?: boolean
}

export interface PriorityTask {
  id: string
  title: string
  due: string
  reason: string
}
