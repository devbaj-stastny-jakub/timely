import { RefreshCwIcon, type LucideIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useNow } from '@/hooks/use-now'
import type { SyncState } from '@/lib/sync-state'
import { formatDateTime, formatRelativeTime } from '@/utils/date'

/** One cached remote list (or scheduled push): how many items, when last synced, and a Sync button. */
export function SyncStatusRow({
  icon: Icon,
  title,
  countLabel,
  sync,
  isSyncing,
  onSync,
  unavailableReason,
}: {
  icon: LucideIcon
  title: string
  /** E.g. "42 projects"; `undefined` while loading. */
  countLabel?: string
  sync: SyncState | null | undefined
  isSyncing: boolean
  /** Omit for a sync that only runs on its own schedule. */
  onSync?: () => void
  /** Set when the source is not configured; disables syncing and says why. */
  unavailableReason?: string
}) {
  // Keeps "5 minutes ago" current.
  const now = useNow({ intervalMs: 60_000 })

  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className="font-medium">{title}</span>
          {countLabel && (
            <Badge variant="secondary" className="tabular-nums">
              {countLabel}
            </Badge>
          )}
        </div>
        <span className="text-muted-foreground">
          {unavailableReason ??
            (isSyncing ? (
              'Syncing…'
            ) : sync?.syncedAt ? (
              <span title={formatDateTime(sync.syncedAt)}>
                Synced {formatRelativeTime(sync.syncedAt, now)}
              </span>
            ) : (
              'Never synced'
            ))}
        </span>
        {!unavailableReason && !isSyncing && sync?.lastError && (
          <span className="line-clamp-2 break-words text-destructive">
            Last sync failed {formatRelativeTime(sync.lastAttemptAt, now)}: {sync.lastError}
          </span>
        )}
      </div>
      {onSync && (
        <Button
          variant="outline"
          size="sm"
          disabled={isSyncing || Boolean(unavailableReason)}
          onClick={onSync}
        >
          {isSyncing ? <Spinner /> : <RefreshCwIcon />}
          Sync
        </Button>
      )}
    </div>
  )
}
