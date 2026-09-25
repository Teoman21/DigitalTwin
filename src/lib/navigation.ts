import {
  ActivityIcon,
  BellIcon,
  BrainIcon,
  CalendarDaysIcon,
  HouseIcon,
  InboxIcon,
  ListTodoIcon,
  MessageSquareIcon,
  PlugIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from "lucide-react"

export interface NavItem {
  title: string
  href: string
  icon: LucideIcon
  /** Single-key shortcut shown in the command palette (after "G"). */
  shortcut?: string
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const navGroups: NavGroup[] = [
  {
    label: "Today",
    items: [
      { title: "Home", href: "/", icon: HouseIcon, shortcut: "H" },
      { title: "Chat", href: "/chat", icon: MessageSquareIcon, shortcut: "T" },
      { title: "Approvals", href: "/approvals", icon: ShieldCheckIcon, shortcut: "A" },
    ],
  },
  {
    label: "Life",
    items: [
      { title: "Calendar", href: "/calendar", icon: CalendarDaysIcon, shortcut: "C" },
      { title: "Inbox", href: "/inbox", icon: InboxIcon, shortcut: "I" },
      { title: "Tasks", href: "/tasks", icon: ListTodoIcon },
    ],
  },
  {
    label: "Twin",
    items: [
      { title: "Activity", href: "/activity", icon: ActivityIcon },
      { title: "Memory", href: "/memory", icon: BrainIcon },
    ],
  },
  {
    label: "Settings",
    items: [
      { title: "Autonomy", href: "/settings/autonomy", icon: SlidersHorizontalIcon },
      { title: "Notifications", href: "/settings/notifications", icon: BellIcon },
      { title: "Integrations", href: "/settings/integrations", icon: PlugIcon },
    ],
  },
]

export const navItems = navGroups.flatMap((group) => group.items)

export function findNavItem(pathname: string): NavItem | undefined {
  if (pathname === "/") return navItems.find((item) => item.href === "/")
  return navItems
    .filter((item) => item.href !== "/" && pathname.startsWith(item.href))
    .sort((a, b) => b.href.length - a.href.length)[0]
}
