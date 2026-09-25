import type { LucideIcon } from "lucide-react"

import { EmptyState } from "@/components/twin/empty-state"
import { PageHeader } from "@/components/twin/page-header"
import { Badge } from "@/components/ui/badge"

/** Placeholder for screens that get built together with their feature branch. */
export function ComingSoon({
  title,
  description,
  icon,
  emptyTitle,
  emptyDescription,
  branch,
}: {
  title: string
  description: string
  icon: LucideIcon
  emptyTitle: string
  emptyDescription: string
  branch: string
}) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader title={title} description={description} />
      <EmptyState icon={icon} title={emptyTitle} description={emptyDescription}>
        <Badge variant="outline" className="font-mono">
          {branch}
        </Badge>
      </EmptyState>
    </div>
  )
}
