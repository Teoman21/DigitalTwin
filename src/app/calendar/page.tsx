import type { Metadata } from "next"
import { CalendarDaysIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Calendar" }

export default function CalendarPage() {
  return (
    <ComingSoon
      title="Calendar"
      description="All your calendars in one view."
      icon={CalendarDaysIcon}
      emptyTitle="Connect Google Calendar to get started"
      emptyDescription="Day, week, and agenda views, with everything the twin created or changed clearly marked."
      branch="feature/calendar-management"
    />
  )
}
