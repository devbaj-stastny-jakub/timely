import { useMutation, useQueryClient } from '@tanstack/react-query'

import { db, timetrackerTags } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'
import { trackSync } from '@/lib/sync-state'
import { timetrackerRequest } from '@/lib/timetracker-client'

import type { WorklogTagsResponse } from '../types'

import { timetrackerTagsKeys } from './get-tags'

/**
 * All worklog tags, archived included, so tags on older worklogs still resolve.
 * https://stagil.atlassian.net/wiki/spaces/TCDS/pages/3148743822/Tags+API
 */
export const fetchTimetrackerTags = async () =>
  (await timetrackerRequest<WorklogTagsResponse>('/tag')).worklogTags

/** Replaces the cached tags in one transaction, so a failed write keeps the old list. */
export async function replaceTimetrackerTags(tags: WorklogTagsResponse['worklogTags']) {
  const rows = tags.map((tag) => ({
    id: tag.id,
    name: tag.name,
    description: tag.description ?? '',
    colorIndex: tag.colorIndex ?? null,
    archived: tag.archived,
  }))
  await db.batch([
    db.delete(timetrackerTags),
    ...(rows.length > 0 ? [db.insert(timetrackerTags).values(rows)] : []),
  ])
}

/** Downloads the tags from Timetracker into the local cache. Resolves to how many active ones there are. */
export const syncTimetrackerTags = () =>
  trackSync('timetracker-tags', async () => {
    const tags = await fetchTimetrackerTags()
    await replaceTimetrackerTags(tags)
    return tags.filter((tag) => !tag.archived).length
  })

/** Shared by the Sync button and the daily sync, so both show as one "syncing" state. */
export const syncTimetrackerTagsMutationKey = [...timetrackerTagsKeys.all, 'sync'] as const

export const useSyncTimetrackerTags = (config?: MutationConfig<typeof syncTimetrackerTags>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationKey: syncTimetrackerTagsMutationKey,
    mutationFn: syncTimetrackerTags,
    onSettled: (...args) => {
      // Failures are recorded in the sync state too.
      void queryClient.invalidateQueries({ queryKey: timetrackerTagsKeys.all })
      config?.onSettled?.(...args)
    },
  })
}
