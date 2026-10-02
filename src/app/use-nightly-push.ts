import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { toast } from 'sonner'

import { useSettings } from '@/features/settings/api/get-settings'

import {
  autoPushWorklogsMutationKey,
  getAutoPushStateQueryOptions,
  isAutoPushDue,
  pushedSummary,
  useAutoPushWorklogs,
} from './push-worklogs'

/** Often enough to push within a minute of the hour; a check is one local SQLite read. */
const CHECK_INTERVAL_MS = 60 * 1000

/**
 * Pushes the day's ready entries to Timetracker every night at `AUTO_PUSH_HOUR` while the app
 * runs, catching up on startup or wake after a missed night (see `isAutoPushDue`). Failures are
 * recorded in the sync state and shown in Settings; only the first of a streak is toasted, not
 * every hourly retry.
 */
export function useNightlyPush() {
  const queryClient = useQueryClient()
  const isConfigured = useSettings().data?.hasTimetrackerApiToken ?? false
  // `mutateAsync` is stable across renders.
  const { mutateAsync: autoPush } = useAutoPushWorklogs()

  useEffect(() => {
    if (!isConfigured) return

    const check = async () => {
      if (queryClient.isMutating({ mutationKey: autoPushWorklogsMutationKey }) > 0) return
      const state = await queryClient.fetchQuery({
        ...getAutoPushStateQueryOptions(),
        staleTime: 0,
      })
      if (!isAutoPushDue(state)) return
      try {
        const { pushed } = await autoPush()
        if (pushed.length > 0) toast.success(`Pushed ${pushedSummary(pushed)} to Timetracker`)
      } catch (error) {
        if (!state?.lastError) toast.error(`Nightly push failed: ${(error as Error).message}`)
      }
    }

    void check()
    const id = setInterval(() => void check(), CHECK_INTERVAL_MS)
    return () => clearInterval(id)
  }, [queryClient, isConfigured, autoPush])
}
