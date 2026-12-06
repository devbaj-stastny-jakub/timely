import type { timeEntries } from '@/lib/db'

export type TimeEntry = typeof timeEntries.$inferSelect

/** What an entry is about. All optional: an entry can be just a time range, filled in later. */
export type TimeEntryDetails = Pick<TimeEntry, 'description' | 'projectKey' | 'issueKey' | 'tagIds'>

/** Picker options, supplied by the app layer from the Jira / Timetracker caches. */
/** `avatar` is a `data:` URL. */
export type ProjectOption = { key: string; name: string; avatar: string | null }
export type TagOption = { id: number; name: string }

/** A search result in the issue field. `summary` is the issue's title, `null` when unknown. */
export type IssueOption = { key: string; summary: string | null }

/**
 * Finds issues for the issue field, supplied by the app layer (it asks Jira). An empty `query`
 * asks for suggestions before anything is typed; `projectKey` keeps the results to one project.
 */
export type SearchIssues = (params: {
  query: string
  projectKey: string | null
}) => Promise<IssueOption[]>
