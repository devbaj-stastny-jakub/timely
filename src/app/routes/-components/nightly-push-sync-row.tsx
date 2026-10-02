import { useIsMutating } from '@tanstack/react-query'
import { UploadIcon } from 'lucide-react'

import { SyncStatusRow } from '@/components/sync-status-row'

import { autoPushWorklogsMutationKey, useAutoPushState } from '../../push-worklogs'

/** Status of the nightly worklog push; it has no button, days are pushed by hand in the calendar. */
export function NightlyPushSyncRow({ isConfigured }: { isConfigured: boolean }) {
  const state = useAutoPushState().data
  const isSyncing = useIsMutating({ mutationKey: autoPushWorklogsMutationKey }) > 0

  return (
    <SyncStatusRow
      icon={UploadIcon}
      title="Nightly worklog push"
      sync={state}
      isSyncing={isSyncing}
      unavailableReason={
        isConfigured ? undefined : 'Add a Timetracker API token in your profile to push worklogs.'
      }
    />
  )
}
