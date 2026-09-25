"use client"

import { useState } from "react"
import { CheckIcon, Undo2Icon } from "lucide-react"

import { AutonomyBadge } from "@/components/twin/autonomy-badge"
import { Button } from "@/components/ui/button"
import type { TwinAction } from "@/lib/types"
import { showUndoToast } from "@/lib/undo-toast"
import { cn } from "@/lib/utils"

/** Short "what I did for you" summary. Every item can be undone. */
export function WhatIDid({ initialActions }: { initialActions: TwinAction[] }) {
  const [actions, setActions] = useState(initialActions)

  function toggleUndo(id: string, undone: boolean) {
    setActions((current) =>
      current.map((action) => (action.id === id ? { ...action, status: undone ? "undone" : "done" } : action))
    )
  }

  return (
    <ul className="flex flex-col divide-y">
      {actions.map((action) => {
        const undone = action.status === "undone"
        return (
          <li key={action.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <CheckIcon
              className={cn("size-4 shrink-0", undone ? "text-muted-foreground" : "text-success")}
              aria-hidden
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className={cn("truncate text-sm", undone && "text-muted-foreground line-through")}>
                {action.title}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {action.timeLabel} · {action.summary}
              </span>
            </div>
            <AutonomyBadge level={action.level} className="hidden sm:inline-flex" />
            {!undone && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Undo: ${action.title}`}
                onClick={() => {
                  toggleUndo(action.id, true)
                  showUndoToast(`Undid “${action.title}”`, () => toggleUndo(action.id, false))
                }}
              >
                <Undo2Icon />
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
