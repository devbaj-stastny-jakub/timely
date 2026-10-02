import { CheckIcon, UploadIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { TimeEntry } from '@/features/time-entries/types'
import { isPushable, pushableFrom } from '@/features/time-entries/utils/pushable'
import { useNow } from '@/hooks/use-now'

import { failureSummary, pushedSummary, usePushWorklogs } from '../../push-worklogs'

// Lives in the app layer because it composes two features (time-entries + timetracker).
export function PushWorklogButton({ entry }: { entry: TimeEntry & { endedAt: Date } }) {
  const now = new Date(useNow({ intervalMs: 60_000 }))
  const pushWorklogs = usePushWorklogs({
    onSuccess: (result) => {
      const failure = result.failed[0]
      if (failure) toast.error(`Push to Timetracker failed: ${failure.error.message}`)
      else if (result.pushed.length > 0) toast.success(`Logged ${pushedSummary(result.pushed)}`)
    },
    onError: (error) => toast.error(error.message),
  })

  if (entry.jiraWorklogId) {
    return (
      <Badge variant="secondary">
        <CheckIcon />
        Logged
      </Badge>
    )
  }

  if (!entry.issueKey) return null

  if (!isPushable(entry, now)) {
    return (
      <span className="text-xs text-muted-foreground">
        {entry.startedAt < pushableFrom(now)
          ? 'Only today and yesterday can be logged'
          : 'Can be logged once it has ended'}
      </span>
    )
  }

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pushWorklogs.isPending}
      onClick={() => pushWorklogs.mutate({ ids: [entry.id] })}
    >
      {pushWorklogs.isPending ? <Spinner /> : <UploadIcon />}
      Push
    </Button>
  )
}

/**
 * Floating pill that pushes every ready entry starting on the day. Only today and yesterday can
 * be logged, so it shows on those two days at most, and only while something is ready.
 */
export function PushDayButton({ entries }: { entries: TimeEntry[] }) {
  const now = new Date(useNow({ intervalMs: 60_000 }))
  const pushWorklogs = usePushWorklogs({
    onSuccess: (result) => {
      const failure = failureSummary(result)
      if (failure) toast.error(failure)
      else if (result.pushed.length > 0) toast.success(`Logged ${pushedSummary(result.pushed)}`)
    },
    onError: (error) => toast.error(error.message),
  })

  const ready = entries.filter((entry) => isPushable(entry, now))
  if (ready.length === 0 && !pushWorklogs.isPending) return null

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="sm"
            className="rounded-full pr-1.5 pl-2.5 shadow-lg"
            disabled={pushWorklogs.isPending}
            onClick={() => pushWorklogs.mutate({ ids: ready.map((entry) => entry.id) })}
          />
        }
      >
        {pushWorklogs.isPending ? <Spinner /> : <UploadIcon />}
        Push
        {ready.length > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-foreground/20 px-1.5 text-xs tabular-nums">
            {ready.length}
          </span>
        )}
      </TooltipTrigger>
      {ready.length > 0 && (
        <TooltipContent>Log {pushedSummary(ready)} to Timetracker</TooltipContent>
      )}
    </Tooltip>
  )
}
