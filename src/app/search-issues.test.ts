import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getJiraIssueSummaries,
  getMyOpenJiraIssues,
  searchJiraIssues,
} from '@/features/jira/api/search-issues'
import { getRecentIssueKeys } from '@/features/time-entries/api/get-recent-issue-keys'

import { searchIssues } from './search-issues'

vi.mock('@/features/jira/api/search-issues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/jira/api/search-issues')>()),
  searchJiraIssues: vi.fn(),
  getMyOpenJiraIssues: vi.fn(),
  getJiraIssueSummaries: vi.fn(),
}))
vi.mock('@/features/time-entries/api/get-recent-issue-keys', () => ({
  getRecentIssueKeys: vi.fn(),
}))

describe('searchIssues', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getRecentIssueKeys).mockResolvedValue(['WEB-1', 'WEB-2'])
  })

  it('sends typed text to Jira', async () => {
    vi.mocked(searchJiraIssues).mockResolvedValue([{ key: 'WEB-9', summary: 'Login' }])
    expect(await searchIssues({ query: 'login', projectKey: null })).toEqual([
      { key: 'WEB-9', summary: 'Login' },
    ])
    expect(getRecentIssueKeys).not.toHaveBeenCalled()
  })

  it('suggests recent issues, then my open ones, without duplicates', async () => {
    vi.mocked(getJiraIssueSummaries).mockResolvedValue([
      { key: 'WEB-1', summary: 'One' },
      { key: 'WEB-2', summary: 'Two' },
    ])
    vi.mocked(getMyOpenJiraIssues).mockResolvedValue([
      { key: 'WEB-2', summary: 'Two' },
      { key: 'WEB-3', summary: 'Three' },
    ])
    expect(await searchIssues({ query: '', projectKey: 'WEB' })).toEqual([
      { key: 'WEB-1', summary: 'One' },
      { key: 'WEB-2', summary: 'Two' },
      { key: 'WEB-3', summary: 'Three' },
    ])
    expect(getRecentIssueKeys).toHaveBeenCalledWith({ projectKey: 'WEB', limit: 5 })
  })

  it('still suggests recent issues when Jira is unreachable', async () => {
    vi.mocked(getJiraIssueSummaries).mockRejectedValue(new Error('offline'))
    vi.mocked(getMyOpenJiraIssues).mockRejectedValue(new Error('offline'))
    expect(await searchIssues({ query: '', projectKey: null })).toEqual([
      { key: 'WEB-1', summary: null },
      { key: 'WEB-2', summary: null },
    ])
  })

  it('fails when there is nothing to suggest without Jira', async () => {
    vi.mocked(getRecentIssueKeys).mockResolvedValue([])
    vi.mocked(getJiraIssueSummaries).mockResolvedValue([])
    vi.mocked(getMyOpenJiraIssues).mockRejectedValue(new Error('offline'))
    await expect(searchIssues({ query: '', projectKey: null })).rejects.toThrow('offline')
  })
})
