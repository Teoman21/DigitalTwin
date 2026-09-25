import { CircleHelpIcon, LinkIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { ActionSource } from "@/lib/types"

/** Every agent decision has a "Why?" that shows its reasoning and sources. */
export function WhyPopover({ reasoning, sources }: { reasoning: string; sources?: ActionSource[] }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <CircleHelpIcon data-icon="inline-start" />
          Why?
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Why the twin suggests this</PopoverTitle>
          <PopoverDescription>{reasoning}</PopoverDescription>
        </PopoverHeader>
        {sources && sources.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-sm">
            {sources.map((source) => (
              <li key={source.label} className="flex items-center gap-2 text-muted-foreground">
                <LinkIcon className="size-3.5 shrink-0" aria-hidden />
                {source.href ? (
                  <a href={source.href} className="underline-offset-4 hover:underline">
                    {source.label}
                  </a>
                ) : (
                  <span>{source.label}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
