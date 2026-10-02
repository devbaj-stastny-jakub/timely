import { db } from '@/lib/db'

import { pushableFrom } from '../utils/pushable'

export type PushableFilter = {
  /** Entries that started in `[from, to)`; never earlier than `pushableFrom`. */
  from?: Date
  to?: Date
  ids?: string[]
}

/**
 * Entries a worklog can be made from (see `isPushable`), oldest first. Read right before pushing,
 * so an entry pushed meanwhile is not pushed twice.
 */
export function getPushableTimeEntries({ from, to, ids }: PushableFilter, now = new Date()) {
  const earliest = pushableFrom(now)
  return db.query.timeEntries.findMany({
    where: {
      startedAt: { gte: from && from > earliest ? from : earliest, lt: to },
      endedAt: { lte: now },
      issueKey: { isNotNull: true, ne: '' },
      jiraWorklogId: { isNull: true },
      ...(ids && { id: { in: ids } }),
    },
    orderBy: { startedAt: 'asc' },
  })
}
