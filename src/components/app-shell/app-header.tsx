"use client"

import { usePathname } from "next/navigation"

import { CommandPalette } from "@/components/app-shell/command-palette"
import { KillSwitchButton } from "@/components/app-shell/kill-switch"
import { ThemeToggle } from "@/components/app-shell/theme-toggle"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { findNavItem } from "@/lib/navigation"

export function AppHeader() {
  const pathname = usePathname()
  const current = findNavItem(pathname)

  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="h-4" />
      <span className="text-sm font-medium">{current?.title}</span>
      <div className="flex flex-1 justify-center px-2">
        <CommandPalette />
      </div>
      <div className="flex items-center gap-1">
        <KillSwitchButton />
        <ThemeToggle />
      </div>
    </header>
  )
}
