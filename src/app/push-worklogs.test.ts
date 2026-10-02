import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createTimeEntry } from '@/features/time-entries/api/create-time-entry'
import { getTimeEntries } from '@/features/time-entries/api/get-time-entries'
import { markTimeEntrySynced } from '@/features/time-entries/api/mark-time-entry-synced'
import { startTimer } from '@/features/time-entries/api/start-timer'
import { isPushable } from '@/features/time-entries/utils/pushable'
import type { SyncState } from '@/lib/sync-state'
import { timetrackerRequest } from '@/lib/timetracker-client'
import { createMockTauriDb } from '@/testing/mock-tauri-db'

import {
  autoPushWindow,
  autoPushWorklogs,
  failureSummary,
  isAutoPushDue,
  latestAutoPushAt,
  pushWorklogs,
} from './push-worklogs'

const mockDb = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createMockTauriDb> | undefined,
}))

vi.mock('@tauri-apps/api/core', async () => {
  const { createMockTauriDb } = await import('@/testing/mock-tauri-db')
  mockDb.current = createMockTauriDb()
  return { invoke: mockDb.current.invoke }
})

vi.mock('@/lib/timetracker-client', () => ({ timetrackerRequest: vi.fn() }))

const request = vi.mocked(timetrackerRequest)
let nextWorklogId = 1000

const entry = (
  start: Date,
  minutes: number,
  details: { issueKey?: string | null; tagIds?: number[] } = {},
) =>
  createTimeEntry({
    startedAt: start,
    endedAt: new Date(start.getTime() + minutes * 60_000),
    description: '',
    projectKey: null,
    issueKey: details.issueKey === undefined ? 'PROJ-1' : details.issueKey,
    tagIds: details.tagIds ?? [],
  })

const allEntries = () => getTimeEntries({ from: new Date(0), to: new Date(2100, 0) })
const pushedIssueKeys = () =>
  request.mock.calls.map(([, options]) => (options?.body as { issueKey: string }).issueKey)

const state = (overrides: Partial<SyncState>): SyncState => ({
  resource: 'timetracker-worklogs',
  syncedAt: null,
  lastAttemptAt: new Date(0),
  lastError: null,
  ...overrides,
})

beforeEach(async () => {
  // Wednesday evening; only Tuesday and Wednesday can be logged.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 30, 22))
  await allEntries() // runs migrations on first use
  mockDb.current!.sqlite.exec('DELETE FROM time_entries; DELETE FROM sync_state')
  request.mockReset()
  request.mockImplementation(async () => ({ jiraWorklogId: nextWorklogId++ }))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('pushWorklogs', () => {
  it('pushes only finished entries with an issue that are not pushed yet', async () => {
    const day = new Date(2026, 8, 30)
    const ready = await entry(new Date(2026, 8, 30, 9), 90, { issueKey: 'PROJ-1', tagIds: [4] })
    await entry(new Date(2026, 8, 30, 11), 30, { issueKey: null })
    const pushed = await entry(new Date(2026, 8, 30, 12), 30, { issueKey: 'PROJ-2' })
    await markTimeEntrySynced({ id: pushed.id, jiraWorklogId: '1' })
    await entry(new Date(2026, 9, 1, 9), 30, { issueKey: 'PROJ-3' }) // next day, in the future
    await startTimer({ issueKey: 'PROJ-4', description: '' })

    const result = await pushWorklogs({ from: day, to: new Date(2026, 9, 1) })

    expect(result.pushed.map((e) => e.id)).toEqual([ready.id])
    expect(result.failed).toEqual([])
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0]![1]!.body).toMatchObject({
      issueKey: 'PROJ-1',
      durationInSeconds: 90 * 60,
      worklogTagIds: [4],
    })
    const saved = (await allEntries()).find((e) => e.id === ready.id)
    expect(saved?.jiraWorklogId).toBe(String(nextWorklogId - 1))
  })

  it('pushes only today and yesterday, never the future', async () => {
    const monday = await entry(new Date(2026, 8, 28, 23, 30), 60, { issueKey: 'MON-1' })
    const tuesday = await entry(new Date(2026, 8, 29, 0, 0), 30, { issueKey: 'TUE-1' })
    const endsLater = await entry(new Date(2026, 8, 30, 21, 30), 60, { issueKey: 'LATER-1' })

    const result = await pushWorklogs({ ids: [monday.id, tuesday.id, endsLater.id] })

    expect(result.pushed.map((e) => e.id)).toEqual([tuesday.id])
    expect(isPushable(monday)).toBe(false)
    expect(isPushable(tuesday)).toBe(true)
    expect(isPushable(endsLater)).toBe(false)
  })

  it('keeps going when Timetracker rejects an entry', async () => {
    await entry(new Date(2026, 8, 30, 9), 30, { issueKey: 'GONE-1' })
    const ok = await entry(new Date(2026, 8, 30, 10), 30, { issueKey: 'PROJ-1' })
    request.mockImplementationOnce(async () => {
      throw new Error('Issue does not exist')
    })

    const result = await pushWorklogs({})

    expect(result.pushed.map((e) => e.id)).toEqual([ok.id])
    expect(failureSummary(result)).toBe('1 of 2 entries not pushed. GONE-1: Issue does not exist')
  })

  it('never pushes an entry twice when pushes overlap', async () => {
    const first = await entry(new Date(2026, 8, 30, 9), 30)
    await entry(new Date(2026, 8, 30, 10), 30, { issueKey: 'PROJ-2' })

    const [day, single] = await Promise.all([pushWorklogs({}), pushWorklogs({ ids: [first.id] })])

    expect(day.pushed).toHaveLength(2)
    expect(single.pushed).toEqual([])
    expect(pushedIssueKeys()).toEqual(['PROJ-1', 'PROJ-2'])
  })
})

describe('nightly push', () => {
  it('runs at 23:00 each night', () => {
    expect(latestAutoPushAt(new Date(2026, 8, 30, 23, 0))).toEqual(new Date(2026, 8, 30, 23))
    expect(latestAutoPushAt(new Date(2026, 8, 30, 22, 59))).toEqual(new Date(2026, 8, 29, 23))
    expect(latestAutoPushAt(new Date(2026, 9, 1, 0, 30))).toEqual(new Date(2026, 8, 30, 23))
  })

  it('is due once per night and retries failures after an hour', () => {
    const at = new Date(2026, 8, 30, 23, 1)
    expect(isAutoPushDue(null, at)).toBe(true)
    expect(isAutoPushDue(state({ syncedAt: new Date(2026, 8, 29, 23) }), at)).toBe(true)
    expect(isAutoPushDue(state({ syncedAt: new Date(2026, 8, 30, 23) }), at)).toBe(false)
    const failed = (attempt: Date) =>
      state({ syncedAt: new Date(2026, 8, 29, 23), lastAttemptAt: attempt, lastError: 'offline' })
    expect(isAutoPushDue(failed(new Date(2026, 8, 30, 23)), at)).toBe(false)
    expect(isAutoPushDue(failed(new Date(2026, 8, 30, 22)), at)).toBe(true)
  })

  it('covers from the last pushed night up to tonight, so missed nights catch up', () => {
    const at = new Date(2026, 9, 2, 8) // app opened in the morning after two missed nights
    expect(autoPushWindow(state({ syncedAt: new Date(2026, 8, 29, 23, 5) }), at)).toEqual({
      from: new Date(2026, 8, 29),
      to: new Date(2026, 9, 1, 23),
    })
    // A late run (asleep at 23:00) still counts for the night before.
    expect(autoPushWindow(state({ syncedAt: new Date(2026, 9, 1, 7) }), at).from).toEqual(
      new Date(2026, 8, 30),
    )
    expect(autoPushWindow(null, at)).toEqual({
      from: new Date(2026, 9, 1),
      to: new Date(2026, 9, 1, 23),
    })
  })

  it('records a run and fails it when an entry is rejected', async () => {
    vi.setSystemTime(new Date(2026, 8, 30, 23, 0, 30))
    await entry(new Date(2026, 8, 30, 9), 30, { issueKey: 'PROJ-1' })
    await entry(new Date(2026, 8, 30, 23, 15), 15, { issueKey: 'LATE-1' }) // next night's
    await expect(autoPushWorklogs()).resolves.toMatchObject({ pushed: [{ issueKey: 'PROJ-1' }] })
    expect(pushedIssueKeys()).toEqual(['PROJ-1'])

    await entry(new Date(2026, 8, 30, 10), 30, { issueKey: 'GONE-1' })
    request.mockImplementationOnce(async () => {
      throw new Error('Issue does not exist')
    })
    await expect(autoPushWorklogs()).rejects.toThrow('GONE-1: Issue does not exist')
  })
})
