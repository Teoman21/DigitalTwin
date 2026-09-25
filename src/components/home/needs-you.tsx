"use client"

import { useState } from "react"
import { PartyPopperIcon } from "lucide-react"
import { toast } from "sonner"

import { ActionCard } from "@/components/twin/action-card"
import { EmptyState } from "@/components/twin/empty-state"
import { Badge } from "@/components/ui/badge"
import type { ActionStatus, TwinAction } from "@/lib/types"
import { showUndoToast } from "@/lib/undo-toast"

export function NeedsYou({ initialActions }: { initialActions: TwinAction[] }) {
  const [actions, setActions] = useState(initialActions)
  const pending = actions.filter((action) => action.status === "pending")

  function setStatus(id: string, status: ActionStatus) {
    setActions((current) => current.map((action) => (action.id === id ? { ...action, status } : action)))
  }

  function decide(action: TwinAction, status: "approved" | "denied") {
    setStatus(action.id, status)
    showUndoToast(`${status === "approved" ? "Approved" : "Denied"} “${action.title}”`, () =>
      setStatus(action.id, "pending")
    )
  }

  return (
    <section aria-labelledby="needs-you" className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 id="needs-you" className="font-heading font-medium">
          Needs you
        </h2>
        {pending.length > 0 && <Badge>{pending.length}</Badge>}
      </div>

      {pending.length === 0 ? (
        <EmptyState
          icon={PartyPopperIcon}
          title="You're all caught up"
          description="Nothing needs your approval right now. New requests will show up here."
        />
      ) : (
        pending.map((action) => (
          <ActionCard
            key={action.id}
            action={action}
            onApprove={() => decide(action, "approved")}
            onDeny={() => decide(action, "denied")}
            onEdit={() => toast("Editing is coming soon")}
          />
        ))
      )}
    </section>
  )
}
