import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

function confidenceTone(confidence: number) {
  if (confidence >= 0.8) return { label: "High", className: "bg-success" }
  if (confidence >= 0.5) return { label: "Medium", className: "bg-warning" }
  return { label: "Low", className: "bg-destructive" }
}

/** Subtle cue for how sure the twin is. Low confidence always goes to approval. */
export function ConfidenceDot({ confidence, className }: { confidence: number; className?: string }) {
  const tone = confidenceTone(confidence)
  const percent = Math.round(confidence * 100)

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={`${tone.label} confidence, ${percent}%`}
          className={cn("inline-block size-2 shrink-0 rounded-full", tone.className, className)}
        />
      </TooltipTrigger>
      <TooltipContent>
        {tone.label} confidence · {percent}%
      </TooltipContent>
    </Tooltip>
  )
}
