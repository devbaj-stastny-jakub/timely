import {
  getJiraIssueSummaries,
  getMyOpenJiraIssues,
  searchJiraIssues,
  uniqueIssues,
} from '@/features/jira/api/search-issues'
import { getRecentIssueKeys } from '@/features/time-entries/api/get-recent-issue-keys'
import type { IssueOption, SearchIssues } from '@/features/time-entries/types'

const RECENT_LIMIT = 5
const ASSIGNED_LIMIT = 10

/**
 * The entry editor's issue search. Typed text goes to Jira; before anything is typed, the issues
 * time was last tracked on come first, then open issues assigned to the user. Those recent ones
 * still show, without titles, when Jira can't be reached.
 */
export const searchIssues: SearchIssues = async ({ query, projectKey }) => {
  if (query) return searchJiraIssues({ query, projectKey })

  const recentKeys = await getRecentIssueKeys({ projectKey, limit: RECENT_LIMIT })
  const [recent, assigned] = await Promise.allSettled([
    getJiraIssueSummaries(recentKeys),
    getMyOpenJiraIssues({ projectKey, limit: ASSIGNED_LIMIT }),
  ])
  // Nothing to fall back on: let the field say that Jira failed rather than "no issues".
  if (assigned.status === 'rejected' && !recentKeys.length) throw assigned.reason
  const recentIssues: IssueOption[] =
    recent.status === 'fulfilled' ? recent.value : recentKeys.map((key) => ({ key, summary: null }))
  return uniqueIssues([...recentIssues, ...(assigned.status === 'fulfilled' ? assigned.value : [])])
}
