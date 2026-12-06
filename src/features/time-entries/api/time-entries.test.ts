import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockTauriDb } from '@/testing/mock-tauri-db'

import { createTimeEntry } from './create-time-entry'
import { deleteTimeEntry } from './delete-time-entry'
import { getProjectColors } from './get-project-colors'
import { getRecentIssueKeys } from './get-recent-issue-keys'
import { getRunningTimeEntry } from './get-running-time-entry'
import { getTimeEntries } from './get-time-entries'
import { markTimeEntrySynced } from './mark-time-entry-synced'
import { startTimer } from './start-timer'
import { stopTimer } from './stop-timer'
import { updateTimeEntry } from './update-time-entry'

const mockDb = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createMockTauriDb> | undefined,
}))

vi.mock('@tauri-apps/api/core', async () => {
  const { createMockTauriDb } = await import('@/testing/mock-tauri-db')
  mockDb.current = createMockTauriDb()
  return { invoke: mockDb.current.invoke }
})

const allDay = { from: new Date(0), to: new Date(Date.now() + 86_400_000) }

describe('time entries', () => {
  beforeEach(async () => {
    await getRunningTimeEntry() // runs migrations on first use
    mockDb.current!.sqlite.exec('DELETE FROM time_entries')
  })

  it('applies migrations once and records them for drizzle-kit', async () => {
    await getRunningTimeEntry()
    await getRunningTimeEntry()
    const folders = Object.keys(import.meta.glob('/drizzle/*/migration.sql'))
    const rows = mockDb
      .current!.sqlite.prepare('SELECT name, hash FROM __drizzle_migrations ORDER BY name')
      .all()
    expect(rows).toHaveLength(folders.length)
    expect(rows[0]).toMatchObject({ name: expect.stringMatching(/^\d{14}_init$/) })
  })

  it('starts and stops a timer', async () => {
    const entry = await startTimer({ issueKey: 'PROJ-1', description: 'Coding' })
    expect(entry).toMatchObject({ issueKey: 'PROJ-1', description: 'Coding', endedAt: null })
    expect(entry.startedAt).toBeInstanceOf(Date)

    expect((await getRunningTimeEntry())?.id).toBe(entry.id)

    await stopTimer({ id: entry.id })
    expect(await getRunningTimeEntry()).toBeNull()

    const [stopped] = await getTimeEntries(allDay)
    expect(stopped?.endedAt).toBeInstanceOf(Date)
  })

  it('snaps a stopped timer to the 15-minute grid', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 8, 30, 9, 7))
      const entry = await startTimer({ issueKey: null, description: '' })
      vi.setSystemTime(new Date(2026, 8, 30, 10, 8))
      expect(await stopTimer({ id: entry.id })).toMatchObject({
        startedAt: new Date(2026, 8, 30, 9),
        endedAt: new Date(2026, 8, 30, 10, 15),
      })
      expect(await stopTimer({ id: entry.id })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops the running timer when a new one starts', async () => {
    const first = await startTimer({ issueKey: 'PROJ-1', description: '' })
    const second = await startTimer({ issueKey: 'PROJ-2', description: '' })

    expect((await getRunningTimeEntry())?.id).toBe(second.id)
    const entries = await getTimeEntries(allDay)
    expect(entries.find((entry) => entry.id === first.id)?.endedAt).not.toBeNull()
  })

  it('filters by range and marks entries synced', async () => {
    const entry = await startTimer({ issueKey: 'PROJ-1', description: '' })
    await stopTimer({ id: entry.id })

    expect(await getTimeEntries({ from: new Date(0), to: new Date(1) })).toEqual([])

    await markTimeEntrySynced({ id: entry.id, jiraWorklogId: '10042' })
    const [synced] = await getTimeEntries(allDay)
    expect(synced).toMatchObject({ jiraWorklogId: '10042', syncedAt: expect.any(Date) })

    await deleteTimeEntry({ id: entry.id })
    expect(await getTimeEntries(allDay)).toEqual([])
  })

  it('creates an entry with only a time range and fills it in later', async () => {
    const startedAt = new Date(2026, 8, 30, 9)
    const endedAt = new Date(2026, 8, 30, 10, 15)
    const entry = await createTimeEntry({
      startedAt,
      endedAt,
      description: 'Planning',
      projectKey: null,
      issueKey: null,
      tagIds: [],
    })
    expect(entry).toMatchObject({ startedAt, endedAt, projectKey: null, tagIds: [] })

    const updated = await updateTimeEntry({ id: entry.id, projectKey: 'PROJ', tagIds: [3, 7] })
    expect(updated).toMatchObject({ description: 'Planning', projectKey: 'PROJ', tagIds: [3, 7] })

    const moved = await updateTimeEntry({
      id: entry.id,
      startedAt: new Date(2026, 8, 30, 11),
      endedAt: new Date(2026, 8, 30, 12),
    })
    expect(moved).toMatchObject({ projectKey: 'PROJ', tagIds: [3, 7] })
  })

  it('rejects empty ranges and edits of pushed entries', async () => {
    const at = new Date(2026, 8, 30, 9)
    const details = { description: '', projectKey: null, issueKey: 'PROJ-1', tagIds: [] }
    await expect(createTimeEntry({ ...details, startedAt: at, endedAt: at })).rejects.toThrow()

    const entry = await createTimeEntry({
      ...details,
      startedAt: at,
      endedAt: new Date(2026, 8, 30, 10),
    })
    await markTimeEntrySynced({ id: entry.id, jiraWorklogId: '10042' })
    await expect(updateTimeEntry({ id: entry.id, description: 'Changed' })).rejects.toThrow(
      /pushed to Jira/,
    )
  })

  it('lists entries overlapping the range', async () => {
    const details = { description: '', projectKey: null, issueKey: null, tagIds: [] }
    const overnight = await createTimeEntry({
      ...details,
      startedAt: new Date(2026, 8, 29, 23),
      endedAt: new Date(2026, 8, 30, 1),
    })
    const monday = { from: new Date(2026, 8, 30), to: new Date(2026, 9, 1) }
    expect((await getTimeEntries(monday)).map((entry) => entry.id)).toEqual([overnight.id])
    expect(await getTimeEntries({ from: new Date(2026, 8, 30, 1), to: monday.to })).toEqual([])
  })

  it('colors projects in the order they were first tracked', async () => {
    const entry = (day: number, projectKey: string | null, issueKey: string | null = null) =>
      createTimeEntry({
        startedAt: new Date(2026, 8, day, 9),
        endedAt: new Date(2026, 8, day, 10),
        description: '',
        projectKey,
        issueKey,
        tagIds: [],
      })
    await entry(3, 'WEB')
    await entry(1, null, 'API-4')
    await entry(2, 'WEB')
    await entry(4, null)

    expect(await getProjectColors()).toEqual({ API: 0, WEB: 1 })
  })

  it('lists issues by when time was last tracked on them', async () => {
    const entry = (day: number, issueKey: string | null) =>
      createTimeEntry({
        startedAt: new Date(2026, 8, day, 9),
        endedAt: new Date(2026, 8, day, 10),
        description: '',
        projectKey: null,
        issueKey,
        tagIds: [],
      })
    await entry(1, 'WEB-1')
    await entry(2, 'A_B-7')
    await entry(3, 'AXB-8')
    await entry(4, 'WEB-2')
    await entry(5, 'WEB-1')
    await entry(6, null)

    expect(await getRecentIssueKeys({ projectKey: null, limit: 3 })).toEqual([
      'WEB-1',
      'WEB-2',
      'AXB-8',
    ])
    expect(await getRecentIssueKeys({ projectKey: 'A_B', limit: 5 })).toEqual(['A_B-7'])
  })
})
