import type { Metadata } from "next"
import { MessageSquareIcon } from "lucide-react"

import { ComingSoon } from "@/components/twin/coming-soon"

export const metadata: Metadata = { title: "Chat" }

export default function ChatPage() {
  return (
    <ComingSoon
      title="Chat"
      description="Talk to your twin. Actions show up as rich cards."
      icon={MessageSquareIcon}
      emptyTitle="No conversations yet"
      emptyDescription="Ask your twin to find a time, draft a reply, or plan your week."
      branch="feature/interfaces"
    />
  )
}
