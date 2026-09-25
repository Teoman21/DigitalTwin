import type { Metadata } from "next"
import { SlidersHorizontalIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Autonomy" }

export default function AutonomyPage() {
  return (
    <ComingSoon
      title="Autonomy"
      description="Choose what the twin can do alone and what needs your approval."
      icon={SlidersHorizontalIcon}
      emptyTitle="Autonomy settings coming soon"
      emptyDescription="A table of action types × levels L0–L4, with plain-language explanations."
      branch="feature/autonomous-actions"
    />
  )
}
