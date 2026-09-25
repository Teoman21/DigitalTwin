import { SparklesIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { AutonomyLevel } from "@/lib/types"
import { cn } from "@/lib/utils"

export const autonomyLevels: Record<AutonomyLevel, { name: string; description: string }> = {
  L0: { name: "Observe", description: "Read-only. Summarizes and informs." },
  L1: { name: "Suggest", description: "Proposes an action. You do it yourself." },
  L2: { name: "Approve", description: "Prepares the action and waits for your approval." },
  L3: { name: "Act & notify", description: "Acts on its own, then tells you (with undo)." },
  L4: { name: "Autonomous", description: "Acts silently. Shows up in the daily digest." },
}

export function AutonomyBadge({ level, className }: { level: AutonomyLevel; className?: string }) {
  const info = autonomyLevels[level]

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className={cn("font-mono text-[0.7rem]", className)}>
          {level} · {info.name}
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-56">{info.description}</TooltipContent>
    </Tooltip>
  )
}

/** Marks anything the twin created or changed. */
export function AgentBadge({ className }: { className?: string }) {
  return (
    <Badge variant="secondary" className={cn("gap-1 text-primary", className)}>
      <SparklesIcon aria-hidden />
      Twin
    </Badge>
  )
}
