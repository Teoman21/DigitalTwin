import type { Metadata } from "next"
import { ListTodoIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Tasks" }

export default function TasksPage() {
  return (
    <ComingSoon
      title="Tasks"
      description="One list from email, calendar, chat, and voice."
      icon={ListTodoIcon}
      emptyTitle="No tasks yet"
      emptyDescription="Tasks the twin finds in your email and chats will be suggested here."
      branch="feature/task-goal-management"
    />
  )
}
