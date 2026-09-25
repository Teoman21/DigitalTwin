import type { Metadata } from "next"
import { PlugIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Integrations" }

export default function IntegrationsPage() {
  return (
    <ComingSoon
      title="Integrations"
      description="Connected accounts, permissions, and health."
      icon={PlugIcon}
      emptyTitle="No accounts connected"
      emptyDescription="Connect Google to let your twin read your calendar and email (read-only to start)."
      branch="feature/interfaces"
    />
  )
}
