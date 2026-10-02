import { queryOptions, useQuery } from '@tanstack/react-query'
import { count, eq } from 'drizzle-orm'

import { db, timetrackerTags } from '@/lib/db'
import { getSyncState } from '@/lib/sync-state'

type TagsFilter = { includeArchived?: boolean }

export const timetrackerTagsKeys = {
  all: ['timetracker', 'tags'] as const,
  list: ({ includeArchived = false }: TagsFilter = {}) =>
    [...timetrackerTagsKeys.all, 'list', { includeArchived }] as const,
  summary: () => [...timetrackerTagsKeys.all, 'summary'] as const,
}

/**
 * Cached tags, for pickers: only active ones unless `includeArchived`, which past entries still
 * refer to. Filled by `syncTimetrackerTags`.
 */
export const getTimetrackerTags = ({ includeArchived = false }: TagsFilter = {}) =>
  db.query.timetrackerTags.findMany({
    where: includeArchived ? undefined : { archived: false },
    orderBy: { name: 'asc' },
  })

export const getTimetrackerTagsQueryOptions = (filter: TagsFilter = {}) =>
  queryOptions({
    queryKey: timetrackerTagsKeys.list(filter),
    queryFn: () => getTimetrackerTags(filter),
  })

export const useTimetrackerTags = (filter: TagsFilter = {}) =>
  useQuery(getTimetrackerTagsQueryOptions(filter))

/** How many active tags are cached and when they were last synced. */
export async function getTimetrackerTagsSummary() {
  const [[row], sync] = await Promise.all([
    db.select({ count: count() }).from(timetrackerTags).where(eq(timetrackerTags.archived, false)),
    getSyncState('timetracker-tags'),
  ])
  return { count: row?.count ?? 0, sync }
}

export const getTimetrackerTagsSummaryQueryOptions = () =>
  queryOptions({
    queryKey: timetrackerTagsKeys.summary(),
    queryFn: getTimetrackerTagsSummary,
  })

export const useTimetrackerTagsSummary = () => useQuery(getTimetrackerTagsSummaryQueryOptions())
