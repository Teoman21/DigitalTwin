import type { Metadata } from "next"
import { ActivityIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Activity" }

export default function ActivityPage() {
  return (
    <ComingSoon
      title="Activity"
      description="Everything the twin did, why, and how to undo it."
      icon={ActivityIcon}
      emptyTitle="No activity yet"
      emptyDescription="Every action is logged with what, why, and what triggered it."
      branch="feature/autonomous-actions"
    />
  )
}
