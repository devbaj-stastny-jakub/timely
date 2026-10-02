import { beforeEach, describe, expect, it, vi } from 'vitest'

import { jiraImageDataUrl, jiraRequest } from '@/lib/jira-client'
import { createMockTauriDb } from '@/testing/mock-tauri-db'

import type { JiraProjectResponse } from '../types'

import { getJiraProjects, getJiraProjectsSummary } from './get-projects'
import { replaceJiraProjects, syncJiraProjects } from './sync-projects'

const mockDb = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createMockTauriDb> | undefined,
}))

vi.mock('@tauri-apps/api/core', async () => {
  const { createMockTauriDb } = await import('@/testing/mock-tauri-db')
  mockDb.current = createMockTauriDb()
  return { invoke: mockDb.current.invoke }
})

vi.mock('@/lib/jira-client', () => ({ jiraRequest: vi.fn(), jiraImageDataUrl: vi.fn() }))

const project = (n: number): JiraProjectResponse => ({
  id: String(10_000 + n),
  key: `P${String(n).padStart(3, '0')}`,
  name: `Project ${n}`,
  projectTypeKey: 'software',
  avatarUrls: { '48x48': `https://example.com/${n}.png` },
})

describe('jira projects cache', () => {
  beforeEach(async () => {
    await getJiraProjects() // runs migrations on first use
    mockDb.current!.sqlite.exec('DELETE FROM jira_projects; DELETE FROM sync_state')
    vi.mocked(jiraRequest).mockReset()
    vi.mocked(jiraImageDataUrl).mockReset()
  })

  it('replaces the cached list', async () => {
    await replaceJiraProjects([project(1), project(2)])
    await replaceJiraProjects([project(3)])
    expect(await getJiraProjects()).toEqual([
      {
        id: '10003',
        key: 'P003',
        name: 'Project 3',
        projectTypeKey: 'software',
        avatarUrl: 'https://example.com/3.png',
        avatar: null,
      },
    ])
  })

  it('stores more projects than fit in one insert', async () => {
    await replaceJiraProjects(Array.from({ length: 450 }, (_, i) => project(i)))
    expect((await getJiraProjectsSummary()).count).toBe(450)
  })

  it('follows pagination and records the sync', async () => {
    vi.mocked(jiraRequest)
      .mockResolvedValueOnce({ values: [project(1), project(2)], isLast: false })
      .mockResolvedValueOnce({ values: [project(3)], isLast: true })

    vi.mocked(jiraImageDataUrl).mockImplementation(async (url) => {
      if (url.endsWith('/2.png')) throw new Error('Jira responded 404')
      return `data:image/png;base64,${url.slice(-5, -4)}`
    })

    await expect(syncJiraProjects()).resolves.toBe(3)

    expect(vi.mocked(jiraRequest).mock.calls.map(([, options]) => options?.query?.startAt)).toEqual(
      [0, 100],
    )
    const summary = await getJiraProjectsSummary()
    expect(summary.count).toBe(3)
    expect(summary.sync).toMatchObject({ lastError: null, syncedAt: expect.any(Date) })
    // A failed avatar download doesn't fail the sync.
    expect((await getJiraProjects()).map((cached) => cached.avatar)).toEqual([
      'data:image/png;base64,1',
      null,
      'data:image/png;base64,3',
    ])
  })

  it('keeps the old list when Jira fails', async () => {
    await replaceJiraProjects([project(1)])
    vi.mocked(jiraRequest).mockRejectedValueOnce(new Error('Jira responded 503'))

    await expect(syncJiraProjects()).rejects.toThrow('Jira responded 503')

    const summary = await getJiraProjectsSummary()
    expect(summary.count).toBe(1)
    expect(summary.sync).toMatchObject({ syncedAt: null, lastError: 'Jira responded 503' })
  })
})
