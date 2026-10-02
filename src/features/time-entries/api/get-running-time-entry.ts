import { queryOptions, useQuery } from '@tanstack/react-query'

import { db } from '@/lib/db'

import { timeEntriesKeys } from './query-keys'

export const getRunningTimeEntry = async () =>
  (await db.query.timeEntries.findFirst({ where: { endedAt: { isNull: true } } })) ?? null

export const getRunningTimeEntryQueryOptions = () =>
  queryOptions({
    queryKey: timeEntriesKeys.running(),
    queryFn: getRunningTimeEntry,
  })

export const useRunningTimeEntry = () => useQuery(getRunningTimeEntryQueryOptions())
