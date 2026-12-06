import { JiraError, jiraRequest } from '@/lib/jira-client'

import type {
  JiraBulkFetchResponse,
  JiraIssuePickerResponse,
  JiraIssueSearchResponse,
  JiraIssueSuggestion,
  JiraIssueSummaryResponse,
} from '../types'

const projectKeyPattern = /^[A-Z][A-Z0-9_]*$/
const issueKeyPattern = /^([A-Z][A-Z0-9_]*)-\d+$/

/** `project = "PROJ"`, or nothing for all projects. Keys are checked so the JQL can't be broken. */
function projectClause(projectKey: string | null) {
  if (projectKey === null) return null
  if (!projectKeyPattern.test(projectKey)) throw new Error(`Not a Jira project key: ${projectKey}`)
  return `project = "${projectKey}"`
}

const toSuggestion = (issue: JiraIssueSummaryResponse): JiraIssueSuggestion => ({
  key: issue.key,
  summary: issue.fields.summary ?? null,
})

/** First occurrence of each key wins, so earlier sources rank higher. */
export function uniqueIssues(issues: JiraIssueSuggestion[]) {
  const seen = new Set<string>()
  return issues.filter((issue) => !seen.has(issue.key) && seen.add(issue.key))
}

/** The issue with this exact key, or `null` when there is none (or it can't be seen). */
async function getJiraIssue(key: string) {
  try {
    const issue = await jiraRequest<JiraIssueSummaryResponse>(
      `/rest/api/3/issue/${encodeURIComponent(key)}`,
      { query: { fields: 'summary' } },
    )
    return toSuggestion(issue)
  } catch (error) {
    if (error instanceof JiraError && error.status === 404) return null
    throw error
  }
}

/**
 * Issues matching `query` by key or title, through Jira's issue picker (what Jira's own "link
 * issue" field uses). A full key (`PROJ-123`) is also looked up directly and comes first, since
 * Jira can't match the start of a number. With `projectKey`, only that project's issues.
 */
export async function searchJiraIssues({
  query,
  projectKey,
}: {
  query: string
  projectKey: string | null
}) {
  const jql = projectClause(projectKey)
  const exactKey = issueKeyPattern.test(query.toUpperCase()) ? query.toUpperCase() : null
  const [exact, picker] = await Promise.all([
    exactKey ? getJiraIssue(exactKey) : null,
    jiraRequest<JiraIssuePickerResponse>('/rest/api/3/issue/picker', {
      query: {
        query,
        showSubTasks: true,
        showSubTaskParent: true,
        ...(jql && { currentJQL: jql }),
      },
    }),
  ])
  // Matches first; recently viewed issues (`hs`) ignore `currentJQL`, so they're filtered below.
  const sections = [...picker.sections].sort(
    (a, b) => Number(b.id === 'cs') - Number(a.id === 'cs'),
  )
  const found = sections.flatMap((section) =>
    section.issues.map((issue) => ({
      key: issue.key,
      summary: issue.summaryText ?? issue.summary ?? null,
    })),
  )
  return uniqueIssues([...(exact ? [exact] : []), ...found]).filter(
    (issue) => projectKey === null || issue.key.startsWith(`${projectKey}-`),
  )
}

/** Unresolved issues assigned to the user, most recently updated first. */
export async function getMyOpenJiraIssues({
  projectKey,
  limit,
}: {
  projectKey: string | null
  limit: number
}) {
  const jql = [
    'assignee = currentUser()',
    'statusCategory != Done',
    projectClause(projectKey),
  ].filter(Boolean)
  const response = await jiraRequest<JiraIssueSearchResponse>('/rest/api/3/search/jql', {
    query: {
      jql: `${jql.join(' AND ')} ORDER BY updated DESC`,
      fields: 'summary',
      maxResults: limit,
    },
  })
  return response.issues.map(toSuggestion)
}

/**
 * Titles of the given issues, in the given order. A key Jira doesn't know (deleted, moved, or
 * mistyped) keeps a `null` summary rather than disappearing.
 */
export async function getJiraIssueSummaries(keys: string[]) {
  if (keys.length === 0) return []
  const response = await jiraRequest<JiraBulkFetchResponse>('/rest/api/3/issue/bulkfetch', {
    method: 'POST',
    body: { issueIdsOrKeys: keys, fields: ['summary'] },
  })
  const summaries = new Map(response.issues.map((issue) => [issue.key, issue.fields.summary]))
  return keys.map((key) => ({ key, summary: summaries.get(key) ?? null }))
}
