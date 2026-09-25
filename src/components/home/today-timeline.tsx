import { MapPinIcon } from "lucide-react"

import { AgentBadge } from "@/components/twin/autonomy-badge"
import type { EventKind, TimelineEvent } from "@/lib/types"
import { cn } from "@/lib/utils"

const kindStyles: Record<EventKind, string> = {
  meeting: "bg-primary",
  class: "bg-chart-2",
  focus: "bg-success",
  gym: "bg-warning",
  meal: "bg-muted-foreground/40",
  personal: "bg-muted-foreground/40",
}

export function TodayTimeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="flex flex-col gap-1">
      {events.map((event) => (
        <li key={event.id} className="flex gap-3 rounded-md p-2 hover:bg-muted/50">
          <span className="w-12 shrink-0 pt-0.5 font-mono text-xs text-muted-foreground">{event.start}</span>
          <span className={cn("w-1 shrink-0 rounded-full", kindStyles[event.kind])} aria-hidden />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">{event.title}</span>
              {event.createdByAgent && <AgentBadge />}
            </div>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              {event.start}–{event.end}
              {event.location && (
                <>
                  <span aria-hidden>·</span>
                  <MapPinIcon className="size-3" aria-hidden />
                  {event.location}
                </>
              )}
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}
