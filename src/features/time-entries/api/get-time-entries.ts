import { queryOptions, useQuery } from '@tanstack/react-query'

import { db } from '@/lib/db'

import { timeEntriesKeys } from './query-keys'

type Range = { from: Date; to: Date }

/** Entries overlapping `[from, to)`, including one that started earlier and is still running. */
export const getTimeEntries = ({ from, to }: Range) =>
  db.query.timeEntries.findMany({
    where: {
      startedAt: { lt: to },
      OR: [{ endedAt: { gt: from } }, { endedAt: { isNull: true } }],
    },
    orderBy: { startedAt: 'desc' },
  })

export const getTimeEntriesQueryOptions = (range: Range) =>
  queryOptions({
    queryKey: timeEntriesKeys.list(range),
    queryFn: () => getTimeEntries(range),
  })

export const useTimeEntries = (range: Range) => useQuery(getTimeEntriesQueryOptions(range))
