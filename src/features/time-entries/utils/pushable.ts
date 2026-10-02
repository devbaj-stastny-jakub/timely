import type { TimeEntry } from '../types'

import { addDays } from './calendar'

export type PushableEntry = TimeEntry & { endedAt: Date; issueKey: string }

/**
 * Company rule: worklogs may only be logged for today and yesterday, and never into the future.
 * Returns the earliest start a pushable entry can have (yesterday's midnight).
 */
export const pushableFrom = (now = new Date()) => addDays(now, -1)

/**
 * Finished by `now`, started today or yesterday, has an issue, not pushed yet.
 * Matches `getPushableTimeEntries`.
 */
export const isPushable = (entry: TimeEntry, now = new Date()): entry is PushableEntry =>
  entry.endedAt !== null &&
  entry.endedAt <= now &&
  entry.startedAt >= pushableFrom(now) &&
  Boolean(entry.issueKey) &&
  entry.jiraWorklogId === null
