import { RefreshCwIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'

import { useMyself } from '../api/get-myself'
import type { JiraUser } from '../types'

import { JiraUserAvatar } from './jira-user-avatar'

/** `isConfigured`: site, email and API token are all set, so there is something to connect with. */
export function JiraAccountCard({ isConfigured }: { isConfigured: boolean }) {
  const myselfQuery = useMyself({ enabled: isConfigured })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected account</CardTitle>
        <CardDescription>The Jira user worklogs are pushed as.</CardDescription>
        {isConfigured && (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              disabled={myselfQuery.isFetching}
              onClick={() => void myselfQuery.refetch()}
            >
              {myselfQuery.isFetching ? <Spinner /> : <RefreshCwIcon />}
              Test connection
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {!isConfigured ? (
          <AccountRow
            status={<Badge variant="outline">Not configured</Badge>}
            description="Fill in the Jira site, email and API token below."
          />
        ) : myselfQuery.isSuccess ? (
          <AccountRow
            user={myselfQuery.data}
            status={
              myselfQuery.data.active ? (
                <Badge className="bg-success/10 text-success">Connected</Badge>
              ) : (
                <Badge variant="destructive">Account deactivated</Badge>
              )
            }
          />
        ) : myselfQuery.isError ? (
          <AccountRow
            status={<Badge variant="destructive">Connection failed</Badge>}
            description={myselfQuery.error.message}
          />
        ) : (
          <AccountRow
            status={<Badge variant="secondary">Checking…</Badge>}
            description="Contacting Jira…"
          />
        )}
      </CardContent>
    </Card>
  )
}

function AccountRow({
  user,
  status,
  description,
}: {
  user?: JiraUser
  status: ReactNode
  description?: string
}) {
  return (
    <div className="flex items-center gap-3">
      <JiraUserAvatar user={user} size="lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{user?.displayName ?? 'No account'}</span>
          {status}
        </div>
        <span className="line-clamp-2 break-words text-muted-foreground">
          {user ? (user.emailAddress ?? 'Email hidden by profile visibility') : description}
        </span>
      </div>
    </div>
  )
}
