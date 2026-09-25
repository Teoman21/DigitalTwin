import { CircleIcon } from "lucide-react"

import { NeedsYou } from "@/components/home/needs-you"
import { TodayTimeline } from "@/components/home/today-timeline"
import { WhatIDid } from "@/components/home/what-i-did"
import { PageHeader } from "@/components/twin/page-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  mockApprovals,
  mockEvents,
  mockPriorities,
  mockRecentActions,
  mockToday,
  mockUser,
} from "@/lib/mock-data"

export default function HomePage() {
  const pendingCount = mockApprovals.filter((action) => action.status === "pending").length

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        title={`${mockToday.greeting}, ${mockUser.firstName}`}
        description={`${mockToday.dateLabel} · ${mockEvents.length} events · ${pendingCount} need you`}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Today</CardTitle>
              <CardDescription>Your schedule at a glance</CardDescription>
            </CardHeader>
            <CardContent>
              <TodayTimeline events={mockEvents} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Top priorities</CardTitle>
              <CardDescription>What matters most today</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-3">
                {mockPriorities.map((task) => (
                  <li key={task.id} className="flex items-start gap-3">
                    <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">{task.title}</span>
                      <span className="text-xs text-muted-foreground">{task.reason}</span>
                    </div>
                    <Badge variant="secondary">{task.due}</Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-6 lg:col-span-3">
          <NeedsYou initialActions={mockApprovals} />

          <Card>
            <CardHeader>
              <CardTitle>What I did for you</CardTitle>
              <CardDescription>Since this morning · everything can be undone</CardDescription>
            </CardHeader>
            <CardContent>
              <WhatIDid initialActions={mockRecentActions} />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
