import type { Metadata } from "next"
import { BrainIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Memory" }

export default function MemoryPage() {
  return (
    <ComingSoon
      title="Memory"
      description="What your twin knows about you. Edit or delete anything."
      icon={BrainIcon}
      emptyTitle="Your twin doesn't know anything yet"
      emptyDescription="Facts, preferences, and people will appear here, grouped by topic."
      branch="feature/memory-knowledge"
    />
  )
}
