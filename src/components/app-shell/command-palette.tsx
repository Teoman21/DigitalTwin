"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { MoonIcon, OctagonPauseIcon, PlayIcon, SearchIcon, SparklesIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"

import { useKillSwitch } from "@/components/app-shell/kill-switch"
import { Button } from "@/components/ui/button"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { navGroups, navItems } from "@/lib/navigation"

/** ⌘K: jump anywhere or tell the twin to do anything, from any screen. */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const { paused, setPaused } = useKillSwitch()

  useEffect(() => {
    let awaitingGoKey = false
    let goTimeout: ReturnType<typeof setTimeout> | undefined

    function onKeyDown(event: KeyboardEvent) {
      const key = event.key.toLowerCase()

      if (key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((current) => !current)
        return
      }

      // "G then H/C/A…" navigation, ignored while typing.
      const target = event.target as HTMLElement | null
      const isTyping = target?.closest("input, textarea, select, [contenteditable='true']")
      if (isTyping || event.metaKey || event.ctrlKey || event.altKey) return

      if (awaitingGoKey) {
        awaitingGoKey = false
        clearTimeout(goTimeout)
        const item = navItems.find((navItem) => navItem.shortcut?.toLowerCase() === key)
        if (item) {
          event.preventDefault()
          router.push(item.href)
        }
      } else if (key === "g") {
        awaitingGoKey = true
        goTimeout = setTimeout(() => (awaitingGoKey = false), 1000)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    return () => {
      clearTimeout(goTimeout)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [router])

  function run(action: () => void) {
    setOpen(false)
    setQuery("")
    action()
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="w-full max-w-72 justify-between text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <span className="flex items-center gap-2">
          <SearchIcon data-icon="inline-start" />
          Search or ask your twin…
        </span>
        <KbdGroup className="hidden sm:inline-flex">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Type a command or ask your twin…" value={query} onValueChange={setQuery} />
        <CommandList>
          <CommandEmpty>No results.</CommandEmpty>

          {query.trim() && (
            <CommandGroup heading="Twin">
              <CommandItem value={`ask ${query}`} onSelect={() => run(() => router.push("/chat"))}>
                <SparklesIcon />
                Ask twin: “{query.trim()}”
              </CommandItem>
            </CommandGroup>
          )}

          {navGroups.map((group) => (
            <CommandGroup key={group.label} heading={group.label}>
              {group.items.map((item) => (
                <CommandItem
                  key={item.href}
                  value={`${group.label} ${item.title}`}
                  onSelect={() => run(() => router.push(item.href))}
                >
                  <item.icon />
                  {item.title}
                  {item.shortcut && <CommandShortcut>G {item.shortcut}</CommandShortcut>}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}

          <CommandSeparator />
          <CommandGroup heading="Actions">
            <CommandItem onSelect={() => run(() => setPaused(!paused))}>
              {paused ? <PlayIcon /> : <OctagonPauseIcon />}
              {paused ? "Resume autonomous actions" : "Pause all autonomous actions"}
            </CommandItem>
            <CommandItem onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}>
              {resolvedTheme === "dark" ? <SunIcon /> : <MoonIcon />}
              Toggle theme
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  )
}
