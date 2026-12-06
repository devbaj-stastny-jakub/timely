import { describe, expect, it } from 'vitest'

import { issueInputError, issueSearchParams, resolveIssueInput } from './issue-input'

describe('issue input', () => {
  it('searches a number within the project, anything else everywhere', () => {
    expect(issueSearchParams(' ', 'WEB')).toEqual({ query: '', projectKey: 'WEB' })
    expect(issueSearchParams('12', 'WEB')).toEqual({ query: 'WEB-12', projectKey: 'WEB' })
    expect(issueSearchParams('12', null)).toEqual({ query: '12', projectKey: null })
    expect(issueSearchParams(' login bug ', 'WEB')).toEqual({
      query: 'login bug',
      projectKey: null,
    })
  })

  it('accepts nothing, a number with a project, or a full key', () => {
    expect(issueInputError('', null)).toBeNull()
    expect(issueInputError('12', 'WEB')).toBeNull()
    expect(issueInputError('api-4', null)).toBeNull()
    expect(issueInputError('12', null)).toMatch(/project/)
    expect(issueInputError('login bug', 'WEB')).toMatch(/Pick an issue/)
  })

  it('resolves to the key and its project', () => {
    expect(resolveIssueInput('', 'WEB')).toEqual({ projectKey: 'WEB', issueKey: null })
    expect(resolveIssueInput('12', 'WEB')).toEqual({ projectKey: 'WEB', issueKey: 'WEB-12' })
    expect(resolveIssueInput(' api-4 ', 'WEB')).toEqual({ projectKey: 'API', issueKey: 'API-4' })
  })
})
