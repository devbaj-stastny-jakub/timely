import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, Link, Outlet } from '@tanstack/react-router'
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools'

import { AppLayout } from '@/components/layouts/app-layout'
import { ContentLayout } from '@/components/layouts/content-layout'
import { useJiraProjects } from '@/features/jira/api/get-projects'
import { getSettingsQueryOptions, useSettings } from '@/features/settings/api/get-settings'
import { Timer } from '@/features/time-entries/components/timer'
import { useTimetrackerTags } from '@/features/timetracker/api/get-tags'

import { useDailySync } from '../use-daily-sync'
import { useMcpServer } from '../use-mcp-server'
import { useNightlyPush } from '../use-nightly-push'

import { AccountNavCard } from './-components/account-nav-card'

type RouterContext = {
  queryClient: QueryClient
}

export const Route = createRootRouteWithContext<RouterContext>()({
  // The sidebar account card needs settings to know whether Jira is configured.
  loader: ({ context: { queryClient } }) => queryClient.ensureQueryData(getSettingsQueryOptions()),
  component: RootComponent,
  notFoundComponent: NotFound,
})

function RootComponent() {
  useDailySync()
  useNightlyPush()
  useMcpServer()
  const projects = useJiraProjects().data ?? []
  const tags = useTimetrackerTags().data ?? []
  const timerShortcut = useSettings().data?.timerShortcut ?? ''

  return (
    <AppLayout
      sidebarHeader={<Timer projects={projects} tags={tags} shortcut={timerShortcut} />}
      sidebarFooter={<AccountNavCard />}
    >
      <Outlet />
      {import.meta.env.DEV && <TanStackRouterDevtools position="bottom-right" />}
    </AppLayout>
  )
}

function NotFound() {
  return (
    <ContentLayout>
      <p className="text-sm">
        Page not found.{' '}
        <Link to="/" className="font-medium text-primary underline underline-offset-4">
          Go to Calendar
        </Link>
      </p>
    </ContentLayout>
  )
}
