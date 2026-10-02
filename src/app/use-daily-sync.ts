import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { getJiraProjectsSummaryQueryOptions } from '@/features/jira/api/get-projects'
import { syncJiraProjectsMutationKey, useSyncJiraProjects } from '@/features/jira/api/sync-projects'
import { useSettings } from '@/features/settings/api/get-settings'
import { getTimetrackerTagsSummaryQueryOptions } from '@/features/timetracker/api/get-tags'
import {
  syncTimetrackerTagsMutationKey,
  useSyncTimetrackerTags,
} from '@/features/timetracker/api/sync-tags'
import { isSyncDue } from '@/lib/sync-state'

const CHECK_INTERVAL_MS = 15 * 60 * 1000

/**
 * Keeps the cached Jira projects and Timetracker tags fresh: checks on startup and every
 * 15 minutes while the app runs, syncing whatever is a day old (see `isSyncDue`).
 * Failures are recorded in the sync state and shown in Settings, not toasted.
 */
export function useDailySync() {
  const queryClient = useQueryClient()
  const settings = useSettings().data
  // `mutateAsync` is stable across renders.
  const { mutateAsync: syncProjects } = useSyncJiraProjects()
  const { mutateAsync: syncTags } = useSyncTimetrackerTags()

  const isJiraConfigured = settings?.isJiraConfigured ?? false
  const isTimetrackerConfigured = settings?.hasTimetrackerApiToken ?? false

  useEffect(() => {
    const jobs = [
      {
        enabled: isJiraConfigured,
        mutationKey: syncJiraProjectsMutationKey,
        getSyncState: async () =>
          (await queryClient.fetchQuery({ ...getJiraProjectsSummaryQueryOptions(), staleTime: 0 }))
            .sync,
        sync: syncProjects,
      },
      {
        enabled: isTimetrackerConfigured,
        mutationKey: syncTimetrackerTagsMutationKey,
        getSyncState: async () =>
          (
            await queryClient.fetchQuery({
              ...getTimetrackerTagsSummaryQueryOptions(),
              staleTime: 0,
            })
          ).sync,
        sync: syncTags,
      },
    ]

    const check = () => {
      for (const job of jobs) {
        if (!job.enabled || queryClient.isMutating({ mutationKey: job.mutationKey }) > 0) continue
        void job
          .getSyncState()
          .then((state) => (isSyncDue(state) ? job.sync() : undefined))
          .catch(() => {
            // Recorded by trackSync.
          })
      }
    }

    check()
    const id = setInterval(check, CHECK_INTERVAL_MS)
    return () => clearInterval(id)
  }, [queryClient, isJiraConfigured, isTimetrackerConfigured, syncProjects, syncTags])
}
