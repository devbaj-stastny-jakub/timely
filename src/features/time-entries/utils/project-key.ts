import type { TimeEntry } from '../types'

/** The entry's project, or the one its issue key belongs to (`TIME-12` → `TIME`). */
export const projectKeyOf = (entry: Pick<TimeEntry, 'projectKey' | 'issueKey'>) =>
  entry.projectKey ?? /^([A-Z][A-Z0-9_]*)-\d+$/.exec(entry.issueKey ?? '')?.[1] ?? null
