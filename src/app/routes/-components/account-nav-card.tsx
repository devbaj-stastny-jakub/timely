import { Link } from '@tanstack/react-router'
import { ChevronRightIcon } from 'lucide-react'

import { AvatarBadge } from '@/components/ui/avatar'
import { useMyself } from '@/features/jira/api/get-myself'
import { JiraUserAvatar } from '@/features/jira/components/jira-user-avatar'
import { useSettings } from '@/features/settings/api/get-settings'

/** Who is signed in to Jira, at the bottom of the sidebar. Opens the profile. */
export function AccountNavCard() {
  const isConfigured = useSettings().data?.isJiraConfigured ?? false
  const myselfQuery = useMyself({ enabled: isConfigured })
  const user = myselfQuery.data

  const [title, subtitle] = !isConfigured
    ? ['Not connected', 'Set up Jira']
    : user
      ? [user.displayName, user.emailAddress ?? 'Jira account']
      : myselfQuery.isError
        ? ['Connection failed', 'Check your profile']
        : ['Connecting…', 'Jira']

  return (
    <Link
      to="/profile"
      className="flex w-full items-center gap-2 overflow-hidden rounded-lg p-2 text-left text-sm ring-sidebar-ring outline-hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 data-[status=active]:bg-sidebar-accent data-[status=active]:text-sidebar-accent-foreground"
    >
      <JiraUserAvatar user={user}>
        {isConfigured && (user || myselfQuery.isError) && (
          <AvatarBadge className={user ? 'bg-success' : 'bg-destructive'} />
        )}
      </JiraUserAvatar>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{title}</span>
        <span className="truncate text-xs text-muted-foreground">{subtitle}</span>
      </span>
      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
