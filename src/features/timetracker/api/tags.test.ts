import { beforeEach, describe, expect, it, vi } from 'vitest'

import { timetrackerRequest } from '@/lib/timetracker-client'
import { createMockTauriDb } from '@/testing/mock-tauri-db'

import { getTimetrackerTags, getTimetrackerTagsSummary } from './get-tags'
import { syncTimetrackerTags } from './sync-tags'

const mockDb = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createMockTauriDb> | undefined,
}))

vi.mock('@tauri-apps/api/core', async () => {
  const { createMockTauriDb } = await import('@/testing/mock-tauri-db')
  mockDb.current = createMockTauriDb()
  return { invoke: mockDb.current.invoke }
})

vi.mock('@/lib/timetracker-client', () => ({ timetrackerRequest: vi.fn() }))

describe('timetracker tags cache', () => {
  beforeEach(async () => {
    await getTimetrackerTags() // runs migrations on first use
    mockDb.current!.sqlite.exec('DELETE FROM timetracker_tags; DELETE FROM sync_state')
  })

  it('syncs tags and lists only active ones', async () => {
    vi.mocked(timetrackerRequest).mockResolvedValueOnce({
      worklogTags: [
        {
          id: 2,
          name: 'testing',
          description: 'Testing activities.',
          colorIndex: 4,
          archived: false,
        },
        { id: 1, name: 'development', description: null, colorIndex: null, archived: false },
        { id: 3, name: 'legacy', description: '', colorIndex: null, archived: true },
      ],
    })

    await expect(syncTimetrackerTags()).resolves.toBe(2)

    expect(timetrackerRequest).toHaveBeenCalledWith('/tag')
    expect(await getTimetrackerTags()).toEqual([
      { id: 1, name: 'development', description: '', colorIndex: null, archived: false },
      {
        id: 2,
        name: 'testing',
        description: 'Testing activities.',
        colorIndex: 4,
        archived: false,
      },
    ])
    expect((await getTimetrackerTags({ includeArchived: true })).map((tag) => tag.name)).toEqual([
      'development',
      'legacy',
      'testing',
    ])
    const summary = await getTimetrackerTagsSummary()
    expect(summary.count).toBe(2)
    expect(summary.sync).toMatchObject({ resource: 'timetracker-tags', lastError: null })
  })

  it('handles an empty tag list', async () => {
    vi.mocked(timetrackerRequest).mockResolvedValueOnce({ worklogTags: [] })
    await expect(syncTimetrackerTags()).resolves.toBe(0)
    expect((await getTimetrackerTagsSummary()).count).toBe(0)
  })
})
