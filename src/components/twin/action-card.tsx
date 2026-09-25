import {
  CalendarDaysIcon,
  CheckIcon,
  CreditCardIcon,
  BrainIcon,
  ListTodoIcon,
  MailIcon,
  PencilIcon,
  SparklesIcon,
  Undo2Icon,
  XIcon,
  type LucideIcon,
} from "lucide-react"

import { AutonomyBadge } from "@/components/twin/autonomy-badge"
import { ConfidenceDot } from "@/components/twin/confidence-dot"
import { WhyPopover } from "@/components/twin/why-popover"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { ActionKind, ActionStatus, TwinAction } from "@/lib/types"
import { cn } from "@/lib/utils"

const kindIcons: Record<ActionKind, LucideIcon> = {
  email: MailIcon,
  event: CalendarDaysIcon,
  task: ListTodoIcon,
  payment: CreditCardIcon,
  memory: BrainIcon,
  generic: SparklesIcon,
}

const statusLabels: Record<ActionStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  denied: "Denied",
  done: "Done",
  undone: "Undone",
}

export interface ActionCardProps {
  action: TwinAction
  onApprove?: () => void
  onEdit?: () => void
  onDeny?: () => void
  onUndo?: () => void
  className?: string
}

/**
 * The single reusable component for every proposed or completed action
 * (email, event, task, payment). Layout: icon, summary, details, actions.
 */
export function ActionCard({ action, onApprove, onEdit, onDeny, onUndo, className }: ActionCardProps) {
  const Icon = kindIcons[action.kind]
  const isPending = action.status === "pending"

  return (
    <Card
      className={cn("gap-4 transition-opacity", !isPending && "opacity-70", className)}
      aria-label={action.title}
    >
      <CardHeader>
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Icon className="size-4" aria-hidden />
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle className="truncate">{action.title}</CardTitle>
            <CardDescription className="truncate">{action.summary}</CardDescription>
          </div>
        </div>
        <CardAction className="flex items-center gap-2">
          <ConfidenceDot confidence={action.confidence} />
          <AutonomyBadge level={action.level} />
        </CardAction>
      </CardHeader>

      {action.preview && (
        <CardContent>
          <p className="line-clamp-4 rounded-md bg-muted/60 p-3 text-sm whitespace-pre-line text-muted-foreground">
            {action.preview}
          </p>
        </CardContent>
      )}

      <CardFooter className="justify-between gap-2">
        <div className="flex items-center gap-1">
          <WhyPopover reasoning={action.reasoning} sources={action.sources} />
          <span className="text-xs text-muted-foreground">{action.timeLabel}</span>
        </div>

        {isPending ? (
          <div className="flex items-center gap-2">
            {onDeny && (
              <Button variant="outline" size="sm" onClick={onDeny}>
                <XIcon data-icon="inline-start" />
                Deny
              </Button>
            )}
            {onEdit && (
              <Button variant="ghost" size="sm" onClick={onEdit}>
                <PencilIcon data-icon="inline-start" />
                Edit
              </Button>
            )}
            {onApprove && (
              <Button size="sm" onClick={onApprove}>
                <CheckIcon data-icon="inline-start" />
                Approve
              </Button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{statusLabels[action.status]}</span>
            {onUndo && action.status !== "undone" && (
              <Button variant="ghost" size="sm" onClick={onUndo}>
                <Undo2Icon data-icon="inline-start" />
                Undo
              </Button>
            )}
          </div>
        )}
      </CardFooter>
    </Card>
  )
}
