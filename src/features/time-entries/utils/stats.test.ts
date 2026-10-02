import { describe, expect, it } from 'vitest'

import type { TimeEntry } from '../types'

import { addMonths, fromIsoMonth, monthDays, startOfMonth, toIsoMonth } from './calendar'
import { monthStats } from './stats'

const september = new Date(2026, 8, 1)
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 8, day, hours, minutes)

let nextId = 0
const entry = (
  startedAt: Date,
  endedAt: Date | null,
  details: Partial<TimeEntry> = {},
): TimeEntry => ({
  id: String(nextId++),
  projectKey: null,
  issueKey: null,
  description: '',
  tagIds: [],
  startedAt,
  endedAt,
  jiraWorklogId: null,
  syncedAt: null,
  createdAt: startedAt,
  updatedAt: startedAt,
  ...details,
})

describe('month', () => {
  it('starts on the 1st and steps across years', () => {
    expect(startOfMonth(at(30, 16))).toEqual(september)
    expect(addMonths(september, 4)).toEqual(new Date(2027, 0, 1))
    expect(addMonths(new Date(2026, 0, 1), -1)).toEqual(new Date(2025, 11, 1))
  })

  it('lists every day', () => {
    expect(monthDays(september)).toHaveLength(30)
    expect(monthDays(new Date(2028, 1, 1))).toHaveLength(29)
    expect(monthDays(september).at(-1)).toEqual(at(30, 0))
  })

  it('round-trips ISO months', () => {
    expect(toIsoMonth(at(30, 16))).toBe('2026-09')
    expect(fromIsoMonth('2026-09')).toEqual(september)
  })
})

describe('monthStats', () => {
  it('sums time per day, project, and tag', () => {
    const stats = monthStats(
      [
        entry(at(2, 9), at(2, 11), { projectKey: 'WEB', tagIds: [1, 2] }),
        entry(at(2, 13), at(2, 14), { issueKey: 'API-3', tagIds: [1] }),
        entry(at(3, 10), at(3, 10, 30)),
      ],
      september,
      at(30, 12),
    )

    expect(stats.totalSeconds).toBe(3.5 * 3600)
    expect(stats.entryCount).toBe(3)
    expect(stats.days[1]).toMatchObject({
      seconds: 3 * 3600,
      projects: [
        { key: 'WEB', seconds: 7200 },
        { key: 'API', seconds: 3600 },
      ],
    })
    expect(stats.projects).toEqual([
      { key: 'WEB', seconds: 7200 },
      { key: 'API', seconds: 3600 },
      { key: null, seconds: 1800 },
    ])
    expect(stats.tags).toEqual([
      { id: 1, seconds: 3 * 3600 },
      { id: 2, seconds: 7200 },
      { id: null, seconds: 1800 },
    ])
  })

  it('clips entries to the month and ends a running one now', () => {
    const stats = monthStats(
      [
        entry(at(30, 22), new Date(2026, 9, 1, 2)),
        entry(new Date(2026, 7, 31, 23), at(1, 1)),
        entry(at(30, 11), null),
      ],
      september,
      at(30, 11, 45),
    )

    expect(stats.days[0]!.seconds).toBe(3600)
    expect(stats.days[29]!.seconds).toBe(2 * 3600 + 45 * 60)
    expect(stats.totalSeconds).toBe(3 * 3600 + 45 * 60)
  })

  it('spreads time over the hours and weekdays it covers', () => {
    // Wednesday.
    const stats = monthStats([entry(at(2, 9, 30), at(2, 11, 15))], september, at(30, 12))

    expect(stats.hourSeconds.slice(9, 12)).toEqual([1800, 3600, 900])
    expect(stats.weekdaySeconds).toEqual([0, 0, 6300, 0, 0, 0, 0])
  })

  it('groups work by issue, or by description when there is none', () => {
    const stats = monthStats(
      [
        entry(at(4, 9), at(4, 10), { issueKey: 'WEB-1', description: 'Review' }),
        entry(at(3, 9), at(3, 11), { issueKey: 'WEB-1', description: 'Implement login' }),
        entry(at(3, 14), at(3, 14, 30), { description: ' Standup ' }),
        entry(at(2, 14), at(2, 14, 30), { description: 'standup' }),
        entry(at(2, 16), at(2, 17)),
      ],
      september,
      at(30, 12),
    )

    expect(stats.work).toEqual([
      {
        key: 'WEB-1',
        issueKey: 'WEB-1',
        projectKey: 'WEB',
        description: 'Review',
        seconds: 3 * 3600,
        entries: 2,
      },
      {
        key: 'note:standup',
        issueKey: null,
        projectKey: null,
        description: 'Standup',
        seconds: 3600,
        entries: 2,
      },
    ])
  })
})
