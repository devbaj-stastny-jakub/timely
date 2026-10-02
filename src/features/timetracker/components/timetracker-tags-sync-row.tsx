import { useIsMutating } from '@tanstack/react-query'
import { TagIcon } from 'lucide-react'
import { toast } from 'sonner'

import { SyncStatusRow } from '@/components/sync-status-row'

import { useTimetrackerTagsSummary } from '../api/get-tags'
import { syncTimetrackerTagsMutationKey, useSyncTimetrackerTags } from '../api/sync-tags'

const plural = (count: number) => `${count} ${count === 1 ? 'tag' : 'tags'}`

export function TimetrackerTagsSyncRow({ isConfigured }: { isConfigured: boolean }) {
  const summary = useTimetrackerTagsSummary().data
  const syncTags = useSyncTimetrackerTags({
    onSuccess: (count) => toast.success(`Synced ${plural(count)} from Timetracker`),
    onError: (error) => toast.error(`Timetracker tags sync failed: ${error.message}`),
  })
  // Also true while the daily sync runs.
  const isSyncing = useIsMutating({ mutationKey: syncTimetrackerTagsMutationKey }) > 0

  return (
    <SyncStatusRow
      icon={TagIcon}
      title="Timetracker tags"
      countLabel={summary && plural(summary.count)}
      sync={summary?.sync}
      isSyncing={isSyncing}
      onSync={() => syncTags.mutate()}
      unavailableReason={
        isConfigured ? undefined : 'Add a Timetracker API token in your profile to sync.'
      }
    />
  )
}
