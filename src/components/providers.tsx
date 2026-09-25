"use client"

import { ThemeProvider } from "next-themes"

import { KillSwitchProvider } from "@/components/app-shell/kill-switch"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider delayDuration={300}>
        <KillSwitchProvider>
          {children}
          <Toaster position="bottom-right" />
        </KillSwitchProvider>
      </TooltipProvider>
    </ThemeProvider>
  )
}
