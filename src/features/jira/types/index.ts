export type JiraUser = {
  accountId: string
  displayName: string
  /** Hidden when the user's Atlassian profile visibility settings restrict it. */
  emailAddress?: string
  timeZone?: string
  active: boolean
  avatarUrls: Record<'16x16' | '24x24' | '32x32' | '48x48', string>
}

/** Item of `GET /rest/api/3/project/search`. */
export type JiraProjectResponse = {
  id: string
  key: string
  name: string
  projectTypeKey?: string
  avatarUrls?: Partial<Record<'16x16' | '24x24' | '32x32' | '48x48', string>>
}

export type JiraProjectsPage = {
  values: JiraProjectResponse[]
  isLast: boolean
  total?: number
}

/** An issue as the pickers show it. `summary` is `null` when Jira could not be asked for it. */
export type JiraIssueSuggestion = { key: string; summary: string | null }

/** `GET /rest/api/3/issue/picker`. */
export type JiraIssuePickerResponse = {
  sections: {
    /** `hs` = recently viewed, `cs` = matching the query (and `currentJQL`). */
    id: string
    issues: { key: string; summaryText?: string; summary?: string }[]
  }[]
}

/** An issue with just its `summary` field, as `search/jql`, `bulkfetch` and `issue/{key}` return it. */
export type JiraIssueSummaryResponse = { key: string; fields: { summary?: string } }

/** `GET /rest/api/3/search/jql`. */
export type JiraIssueSearchResponse = { issues: JiraIssueSummaryResponse[] }

/** `POST /rest/api/3/issue/bulkfetch`. Keys that don't exist come back in `issueErrors`. */
export type JiraBulkFetchResponse = { issues: JiraIssueSummaryResponse[] }
