import { beforeEach, describe, expect, it, vi } from 'vitest'

import { timetrackerRequest } from '@/lib/timetracker-client'

import { deleteWorklog } from './delete-worklog'

vi.mock('@/lib/timetracker-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/timetracker-client')>()),
  timetrackerRequest: vi.fn(),
}))

const result = (error: unknown) => vi.mocked(timetrackerRequest).mockResolvedValueOnce({ error })

describe('deleteWorklog', () => {
  beforeEach(() => vi.mocked(timetrackerRequest).mockReset())

  it('deletes by Jira worklog id', async () => {
    result(null)
    await deleteWorklog({ jiraWorklogId: '230818' })
    expect(timetrackerRequest).toHaveBeenCalledWith('/worklog', {
      method: 'DELETE',
      query: { jiraWorklogId: '230818' },
    })
  })

  it('treats an already deleted worklog as deleted', async () => {
    result({ result: 'WORKLOG_NOT_FOUND', message: null, worklogId: 1 })
    await expect(deleteWorklog({ jiraWorklogId: '1' })).resolves.toBeUndefined()
  })

  it('throws on other refusals', async () => {
    result({ result: 'NO_PERMISSION', message: null, worklogId: 1 })
    await expect(deleteWorklog({ jiraWorklogId: '1' })).rejects.toThrow('NO_PERMISSION')
  })
})
