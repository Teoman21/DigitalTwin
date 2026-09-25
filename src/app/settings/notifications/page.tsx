import type { Metadata } from "next"
import { BellIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Notifications" }

export default function NotificationsPage() {
  return (
    <ComingSoon
      title="Notifications"
      description="Briefs, alerts, quiet hours, and channels."
      icon={BellIcon}
      emptyTitle="Notification settings coming soon"
      emptyDescription="Set your brief times and quiet hours, and preview exactly what you'll get."
      branch="feature/notifications-briefings"
    />
  )
}
