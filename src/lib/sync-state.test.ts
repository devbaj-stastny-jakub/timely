import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockTauriDb } from '@/testing/mock-tauri-db'

import { getSyncState, isSyncDue, trackSync, type SyncState } from './sync-state'

const mockDb = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createMockTauriDb> | undefined,
}))

vi.mock('@tauri-apps/api/core', async () => {
  const { createMockTauriDb } = await import('@/testing/mock-tauri-db')
  mockDb.current = createMockTauriDb()
  return { invoke: mockDb.current.invoke }
})

const HOUR = 60 * 60 * 1000
const now = new Date('2026-09-30T12:00:00.000Z')
const ago = (ms: number) => new Date(now.getTime() - ms)
const state = (overrides: Partial<SyncState>): SyncState => ({
  resource: 'jira-projects',
  syncedAt: null,
  lastAttemptAt: now,
  lastError: null,
  ...overrides,
})

describe('isSyncDue', () => {
  it('is due when never synced', () => {
    expect(isSyncDue(null, now)).toBe(true)
  })

  it('waits a day after a successful sync', () => {
    const synced = (ms: number) => state({ syncedAt: ago(ms), lastAttemptAt: ago(ms) })
    expect(isSyncDue(synced(23 * HOUR), now)).toBe(false)
    expect(isSyncDue(synced(24 * HOUR), now)).toBe(true)
  })

  it('retries a failed sync after an hour', () => {
    const failed = (ms: number) =>
      state({ syncedAt: ago(48 * HOUR), lastAttemptAt: ago(ms), lastError: 'offline' })
    expect(isSyncDue(failed(30 * 60 * 1000), now)).toBe(false)
    expect(isSyncDue(failed(HOUR), now)).toBe(true)
  })
})

describe('trackSync', () => {
  beforeEach(async () => {
    await getSyncState('jira-projects') // runs migrations on first use
    mockDb.current!.sqlite.exec('DELETE FROM sync_state')
  })

  it('records a success', async () => {
    await expect(trackSync('jira-projects', async () => 3)).resolves.toBe(3)
    const saved = await getSyncState('jira-projects')
    expect(saved).toMatchObject({ resource: 'jira-projects', lastError: null })
    expect(saved?.syncedAt).toEqual(saved?.lastAttemptAt)
  })

  it('records a failure and keeps the last success', async () => {
    await trackSync('jira-projects', async () => 3)
    const { syncedAt } = (await getSyncState('jira-projects'))!

    await expect(
      trackSync('jira-projects', () => Promise.reject(new Error('Jira responded 500'))),
    ).rejects.toThrow('Jira responded 500')

    expect(await getSyncState('jira-projects')).toMatchObject({
      syncedAt,
      lastError: 'Jira responded 500',
    })
  })

  it('keeps resources apart', async () => {
    await trackSync('timetracker-tags', async () => 1)
    expect(await getSyncState('jira-projects')).toBeNull()
  })
})
