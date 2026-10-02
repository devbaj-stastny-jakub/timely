import { queryOptions, useQuery } from '@tanstack/react-query'
import { min } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'

import { projectColorSlots } from '../utils/project-colors'

import { timeEntriesKeys } from './query-keys'

/** Color slot per project key, shared by every view so a project looks the same everywhere. */
export async function getProjectColors() {
  const uses = await db
    .select({
      projectKey: timeEntries.projectKey,
      issueKey: timeEntries.issueKey,
      startedAt: min(timeEntries.startedAt),
    })
    .from(timeEntries)
    .groupBy(timeEntries.projectKey, timeEntries.issueKey)
  return projectColorSlots(
    uses.flatMap((use) => (use.startedAt ? [{ ...use, startedAt: use.startedAt }] : [])),
  )
}

export const getProjectColorsQueryOptions = () =>
  queryOptions({
    queryKey: timeEntriesKeys.projectColors(),
    queryFn: getProjectColors,
  })

export const useProjectColors = () => useQuery(getProjectColorsQueryOptions())
