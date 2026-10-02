import { Link } from '@tanstack/react-router'
import { CalendarDaysIcon, ChartColumnIcon, SettingsIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Brand } from '@/components/brand'

const navItems = [
  { to: '/', label: 'Calendar', icon: CalendarDaysIcon },
  { to: '/overview', label: 'Overview', icon: ChartColumnIcon },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
] as const

/** Floating sidebar and page over the dotted canvas (the body's background). */
export function AppLayout({
  children,
  sidebarHeader,
  sidebarFooter,
}: {
  children: ReactNode
  /** Under the brand, above the navigation, e.g. the timer. */
  sidebarHeader?: ReactNode
  /** Pinned to the bottom of the sidebar, e.g. the signed-in account. */
  sidebarFooter?: ReactNode
}) {
  return (
    <div className="flex h-full gap-3 p-3">
      <aside className="flex w-52 shrink-0 flex-col rounded-xl bg-sidebar text-sidebar-foreground shadow-md ring-1 ring-sidebar-border">
        <div className="flex h-12 shrink-0 items-center border-b px-2">
          <Brand />
        </div>
        {sidebarHeader && <div className="border-b p-2">{sidebarHeader}</div>}
        <nav className="flex flex-col gap-1 p-2">
          {navItems.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: true }}
              className="flex h-8 w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm ring-sidebar-ring outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 data-[status=active]:bg-sidebar-accent data-[status=active]:font-medium data-[status=active]:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0"
            >
              <Icon />
              <span className="truncate">{label}</span>
            </Link>
          ))}
        </nav>
        {sidebarFooter && <div className="mt-auto border-t p-2">{sidebarFooter}</div>}
      </aside>
      {/*
        Pages pick their own width: the calendar fills the space, the rest use ContentLayout. The
        scroll box reaches into the gutter (-m-3 p-3) so it doesn't clip a page card's ring and
        shadow.
      */}
      <main className="-m-3 min-w-0 flex-1 overflow-y-auto p-3">{children}</main>
    </div>
  )
}
