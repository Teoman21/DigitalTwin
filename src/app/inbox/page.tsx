import type { Metadata } from "next"
import { InboxIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Inbox" }

export default function InboxPage() {
  return (
    <ComingSoon
      title="Inbox"
      description="Triaged email with summaries and suggested replies."
      icon={InboxIcon}
      emptyTitle="Connect Gmail to get started"
      emptyDescription="Your inbox, sorted into Needs reply, Urgent, FYI, Newsletters, and Receipts."
      branch="feature/email-management"
    />
  )
}
