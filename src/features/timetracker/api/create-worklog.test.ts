import { describe, expect, it, vi } from 'vitest'

import { timetrackerRequest } from '@/lib/timetracker-client'

import { createWorklog } from './create-worklog'

vi.mock('@/lib/timetracker-client', () => ({ timetrackerRequest: vi.fn() }))

describe('createWorklog', () => {
  it('sends time, issue and tags, and no description', async () => {
    await createWorklog({
      issueKey: 'TOPOL-42',
      startedAt: new Date(2026, 9, 2, 10, 0),
      durationSeconds: 75 * 60 + 20,
      tagIds: [1, 5],
    })

    expect(timetrackerRequest).toHaveBeenCalledWith('/worklog', {
      method: 'POST',
      body: {
        issueKey: 'TOPOL-42',
        workDate: '2026-10-02',
        workStartTime: '10:00',
        durationInSeconds: 75 * 60,
        worklogTagIds: [1, 5],
        attributes: [],
      },
    })
  })
})
