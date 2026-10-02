import { queryOptions, useQuery } from '@tanstack/react-query'
import { count } from 'drizzle-orm'

import { db, jiraProjects } from '@/lib/db'
import { getSyncState } from '@/lib/sync-state'

export const jiraProjectsKeys = {
  all: ['jira', 'projects'] as const,
  list: () => [...jiraProjectsKeys.all, 'list'] as const,
  summary: () => [...jiraProjectsKeys.all, 'summary'] as const,
}

/** Cached projects, for pickers. Filled by `syncJiraProjects`. */
export const getJiraProjects = () => db.query.jiraProjects.findMany({ orderBy: { key: 'asc' } })

export const getJiraProjectsQueryOptions = () =>
  queryOptions({
    queryKey: jiraProjectsKeys.list(),
    queryFn: getJiraProjects,
  })

export const useJiraProjects = () => useQuery(getJiraProjectsQueryOptions())

/** How many projects are cached and when they were last synced. */
export async function getJiraProjectsSummary() {
  const [[row], sync] = await Promise.all([
    db.select({ count: count() }).from(jiraProjects),
    getSyncState('jira-projects'),
  ])
  return { count: row?.count ?? 0, sync }
}

export const getJiraProjectsSummaryQueryOptions = () =>
  queryOptions({
    queryKey: jiraProjectsKeys.summary(),
    queryFn: getJiraProjectsSummary,
  })

export const useJiraProjectsSummary = () => useQuery(getJiraProjectsSummaryQueryOptions())
