"use client"

import { createContext, useContext, useState } from "react"
import { OctagonPauseIcon, PlayIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface KillSwitchContextValue {
  paused: boolean
  setPaused: (paused: boolean) => void
}

const KillSwitchContext = createContext<KillSwitchContextValue | null>(null)

// UI-only for now. Will be backed by the `kill_switch` table + policy engine.
export function KillSwitchProvider({ children }: { children: React.ReactNode }) {
  const [paused, setPausedState] = useState(false)

  function setPaused(next: boolean) {
    setPausedState(next)
    toast(next ? "All autonomous actions paused" : "Autonomous actions resumed", {
      description: next ? "The twin will only observe and suggest until you resume." : undefined,
    })
  }

  return <KillSwitchContext.Provider value={{ paused, setPaused }}>{children}</KillSwitchContext.Provider>
}

export function useKillSwitch() {
  const context = useContext(KillSwitchContext)
  if (!context) throw new Error("useKillSwitch must be used within KillSwitchProvider")
  return context
}

/** One button pauses all autonomous actions right away. Always visible in the header. */
export function KillSwitchButton() {
  const { paused, setPaused } = useKillSwitch()

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={paused ? "destructive" : "outline"}
          size="sm"
          aria-pressed={paused}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <PlayIcon data-icon="inline-start" /> : <OctagonPauseIcon data-icon="inline-start" />}
          <span className="hidden sm:inline">{paused ? "Resume twin" : "Pause twin"}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {paused ? "Let the twin act again" : "Pause all autonomous actions"}
      </TooltipContent>
    </Tooltip>
  )
}

export function KillSwitchBanner() {
  const { paused, setPaused } = useKillSwitch()
  if (!paused) return null

  return (
    <div
      role="status"
      className={cn(
        "flex items-center justify-between gap-4 border-b bg-destructive/10 px-6 py-2 text-sm text-destructive"
      )}
    >
      <span className="flex items-center gap-2">
        <OctagonPauseIcon className="size-4" aria-hidden />
        Twin paused. Nothing will run on its own until you resume.
      </span>
      <Button variant="ghost" size="sm" onClick={() => setPaused(false)}>
        Resume
      </Button>
    </div>
  )
}
