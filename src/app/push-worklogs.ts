import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { AUTO_PUSH_HOUR } from '@/config/constants'
import {
  getPushableTimeEntries,
  type PushableFilter,
} from '@/features/time-entries/api/get-pushable-time-entries'
import { markTimeEntrySynced } from '@/features/time-entries/api/mark-time-entry-synced'
import { timeEntriesKeys } from '@/features/time-entries/api/query-keys'
import type { TimeEntry } from '@/features/time-entries/types'
import { addDays, startOfDay } from '@/features/time-entries/utils/calendar'
import { createWorklog } from '@/features/timetracker/api/create-worklog'
import type { MutationConfig } from '@/lib/query-client'
import { getSyncState, SYNC_RETRY_MS, trackSync, type SyncState } from '@/lib/sync-state'
import { durationSeconds, formatDuration } from '@/utils/duration'

// Lives in the app layer because it composes two features (time-entries + timetracker).

export type PushResult = {
  pushed: TimeEntry[]
  /** Timetracker rejected these; the rest were still pushed. */
  failed: { entry: TimeEntry; error: Error }[]
}

const toError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)))

// Every push runs after the previous one and re-reads its entries, so a day pushed by hand while
// the nightly push runs (or clicked twice) never logs an entry twice.
let queue: Promise<unknown> = Promise.resolve()
function serialized<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run, run)
  queue = result.catch(() => undefined)
  return result
}

// Entries whose worklog was created but could not be marked as pushed. Never retried in this
// session, not even by the hourly retry of a failed nightly push: it would log the time twice.
const unrecorded = new Set<string>()

/**
 * Pushes the matching entries that are ready (see `isPushable`: finished, with an issue, not
 * pushed yet, and from today or yesterday only) as Timetracker worklogs, one at a time. An entry Timetracker rejects is skipped; one whose worklog
 * was created but could not be marked as pushed stops the run, since pushing it again would log
 * the time twice.
 */
export const pushWorklogs = (filter: PushableFilter) =>
  serialized(async (): Promise<PushResult> => {
    const result: PushResult = { pushed: [], failed: [] }
    for (const entry of await getPushableTimeEntries(filter)) {
      if (unrecorded.has(entry.id)) continue
      let jiraWorklogId: string
      try {
        const worklog = await createWorklog({
          issueKey: entry.issueKey!,
          startedAt: entry.startedAt,
          durationSeconds: durationSeconds(entry.startedAt, entry.endedAt!),
          tagIds: entry.tagIds,
        })
        jiraWorklogId = String(worklog.jiraWorklogId)
      } catch (error) {
        result.failed.push({ entry, error: toError(error) })
        continue
      }
      try {
        await markTimeEntrySynced({ id: entry.id, jiraWorklogId })
      } catch (error) {
        unrecorded.add(entry.id)
        throw new Error(
          `Worklog added to ${entry.issueKey}, but not marked as pushed: ${toError(error).message}`,
          { cause: error },
        )
      }
      result.pushed.push(entry)
    }
    return result
  })

const pluralEntries = (count: number) => `${count} ${count === 1 ? 'entry' : 'entries'}`

export const pushedSummary = (entries: TimeEntry[]) =>
  `${pluralEntries(entries.length)} (${formatDuration(
    entries.reduce((sum, entry) => sum + durationSeconds(entry.startedAt, entry.endedAt!), 0),
  )})`

export function failureSummary({ pushed, failed }: PushResult) {
  const [first] = failed
  if (!first) return null
  const total = pushed.length + failed.length
  const more = failed.length > 1 ? ` (and ${failed.length - 1} more)` : ''
  return `${failed.length} of ${pluralEntries(total)} not pushed. ${first.entry.issueKey}: ${first.error.message}${more}`
}

export const pushWorklogsMutationKey = ['worklogs', 'push'] as const

export const usePushWorklogs = (config?: MutationConfig<typeof pushWorklogs>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationKey: pushWorklogsMutationKey,
    mutationFn: pushWorklogs,
    onSettled: (...args) => {
      // Some may be pushed even when the run fails.
      void queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      config?.onSettled?.(...args)
    },
  })
}

// ---- Nightly push ----

/** The latest `AUTO_PUSH_HOUR`:00 at or before `now`. */
export function latestAutoPushAt(now = new Date()) {
  const atHour = (day: Date) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate(), AUTO_PUSH_HOUR)
  const today = atHour(now)
  return today <= now ? today : atHour(addDays(now, -1))
}

/**
 * Due once per night at `AUTO_PUSH_HOUR`, or as soon as the app runs after a missed one (closed,
 * asleep). A failed attempt is retried after an hour.
 */
export function isAutoPushDue(state: SyncState | null, now = new Date()) {
  if (!state) return true
  if (state.lastError) return now.getTime() - state.lastAttemptAt.getTime() >= SYNC_RETRY_MS
  return !state.syncedAt || state.syncedAt < latestAutoPushAt(now)
}

/**
 * Entries started from the day of the last successful night up to tonight's push time, so a missed
 * night is caught up and entries started after a push go out the next night. The first run covers
 * only its own day. `getPushableTimeEntries` still drops anything before yesterday: older days
 * cannot be logged any more.
 */
export function autoPushWindow(state: SyncState | null, now = new Date()) {
  const to = latestAutoPushAt(now)
  const lastNight = state?.syncedAt ? latestAutoPushAt(state.syncedAt) : to
  return { from: startOfDay(lastNight), to }
}

const autoPushStateKey = ['worklogs', 'auto-push'] as const

export const getAutoPushStateQueryOptions = () =>
  queryOptions({
    queryKey: autoPushStateKey,
    queryFn: () => getSyncState('timetracker-worklogs'),
  })

export const useAutoPushState = () => useQuery(getAutoPushStateQueryOptions())

/** One nightly run, recorded in the sync state; any rejected entry fails it (retried hourly). */
export const autoPushWorklogs = () =>
  trackSync('timetracker-worklogs', async () => {
    const result = await pushWorklogs(autoPushWindow(await getSyncState('timetracker-worklogs')))
    const failure = failureSummary(result)
    if (failure) throw new Error(failure)
    return result
  })

export const autoPushWorklogsMutationKey = ['worklogs', 'auto-push', 'run'] as const

export const useAutoPushWorklogs = (config?: MutationConfig<typeof autoPushWorklogs>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationKey: autoPushWorklogsMutationKey,
    mutationFn: autoPushWorklogs,
    onSettled: (...args) => {
      void queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      void queryClient.invalidateQueries({ queryKey: autoPushStateKey })
      config?.onSettled?.(...args)
    },
  })
}
