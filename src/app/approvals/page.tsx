import type { Metadata } from "next"
import { ShieldCheckIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Approvals" }

export default function ApprovalsPage() {
  return (
    <ComingSoon
      title="Approvals"
      description="Actions waiting for your OK."
      icon={ShieldCheckIcon}
      emptyTitle="Approvals inbox coming soon"
      emptyDescription="Every L2 action lands here with a preview, the reasoning, and Approve / Edit / Deny."
      branch="feature/autonomous-actions"
    />
  )
}
