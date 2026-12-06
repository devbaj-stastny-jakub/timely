import { beforeEach, describe, expect, it, vi } from 'vitest'

import { JiraError, jiraRequest } from '@/lib/jira-client'

import { getJiraIssueSummaries, getMyOpenJiraIssues, searchJiraIssues } from './search-issues'

vi.mock('@/lib/jira-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/jira-client')>()),
  jiraRequest: vi.fn(),
}))

const picker = (sections: Record<string, string[]>) => ({
  sections: Object.entries(sections).map(([id, keys]) => ({
    id,
    issues: keys.map((key) => ({ key, summaryText: `Title of ${key}`, summary: '<b>html</b>' })),
  })),
})

describe('jira issue search', () => {
  beforeEach(() => vi.mocked(jiraRequest).mockReset())

  it('ranks matches before recently viewed issues and drops duplicates', async () => {
    vi.mocked(jiraRequest).mockResolvedValueOnce(picker({ hs: ['A-1', 'B-2'], cs: ['B-2', 'C-3'] }))
    expect(await searchJiraIssues({ query: 'login', projectKey: null })).toEqual([
      { key: 'B-2', summary: 'Title of B-2' },
      { key: 'C-3', summary: 'Title of C-3' },
      { key: 'A-1', summary: 'Title of A-1' },
    ])
    expect(jiraRequest).toHaveBeenCalledWith('/rest/api/3/issue/picker', {
      query: { query: 'login', showSubTasks: true, showSubTaskParent: true },
    })
  })

  it('puts an exact key first and keeps to the project', async () => {
    vi.mocked(jiraRequest).mockImplementation(async (path) =>
      path === '/rest/api/3/issue/PROJ-12'
        ? { key: 'PROJ-12', fields: { summary: 'Exact' } }
        : picker({ hs: ['OTHER-1', 'PROJ-5'], cs: ['PROJ-12'] }),
    )
    expect(await searchJiraIssues({ query: 'proj-12', projectKey: 'PROJ' })).toEqual([
      { key: 'PROJ-12', summary: 'Exact' },
      { key: 'PROJ-5', summary: 'Title of PROJ-5' },
    ])
    expect(jiraRequest).toHaveBeenCalledWith(
      '/rest/api/3/issue/picker',
      expect.objectContaining({
        query: expect.objectContaining({ currentJQL: 'project = "PROJ"' }),
      }),
    )
  })

  it('treats a missing exact key as no match', async () => {
    vi.mocked(jiraRequest).mockImplementation(async (path) => {
      if (path === '/rest/api/3/issue/PROJ-999') throw new JiraError('Not found', 404)
      return picker({})
    })
    expect(await searchJiraIssues({ query: 'PROJ-999', projectKey: 'PROJ' })).toEqual([])
  })

  it('refuses a project key that would break the JQL', async () => {
    await expect(searchJiraIssues({ query: 'x', projectKey: 'P" OR 1=1' })).rejects.toThrow(
      'Not a Jira project key',
    )
    expect(jiraRequest).not.toHaveBeenCalled()
  })

  it('lists my open issues', async () => {
    vi.mocked(jiraRequest).mockResolvedValueOnce({
      issues: [{ key: 'PROJ-1', fields: { summary: 'Mine' } }],
    })
    expect(await getMyOpenJiraIssues({ projectKey: 'PROJ', limit: 10 })).toEqual([
      { key: 'PROJ-1', summary: 'Mine' },
    ])
    expect(jiraRequest).toHaveBeenCalledWith('/rest/api/3/search/jql', {
      query: {
        jql: 'assignee = currentUser() AND statusCategory != Done AND project = "PROJ" ORDER BY updated DESC',
        fields: 'summary',
        maxResults: 10,
      },
    })
  })

  it('keeps the order of the keys and those Jira does not know', async () => {
    vi.mocked(jiraRequest).mockResolvedValueOnce({
      issues: [{ key: 'B-2', fields: { summary: 'Two' } }],
    })
    expect(await getJiraIssueSummaries(['A-1', 'B-2'])).toEqual([
      { key: 'A-1', summary: null },
      { key: 'B-2', summary: 'Two' },
    ])
    expect(await getJiraIssueSummaries([])).toEqual([])
    expect(jiraRequest).toHaveBeenCalledTimes(1)
  })
})
