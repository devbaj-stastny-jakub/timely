import { beforeEach, describe, expect, it, vi } from 'vitest'

import { createTimeEntry } from '@/features/time-entries/api/create-time-entry'
import { getRunningTimeEntry } from '@/features/time-entries/api/get-running-time-entry'
import { getTimeEntry } from '@/features/time-entries/api/get-time-entry'
import { markTimeEntrySynced } from '@/features/time-entries/api/mark-time-entry-synced'
import { deleteWorklog } from '@/features/timetracker/api/delete-worklog'
import { McpRpcError } from '@/lib/mcp'
import { createMockTauriDb } from '@/testing/mock-tauri-db'

import { callTool, listTools } from './handle-request'

const mockDb = vi.hoisted(() => ({
  current: undefined as ReturnType<typeof createMockTauriDb> | undefined,
}))

vi.mock('@tauri-apps/api/core', async () => {
  const { createMockTauriDb } = await import('@/testing/mock-tauri-db')
  mockDb.current = createMockTauriDb()
  return { invoke: mockDb.current.invoke }
})

vi.mock('@/features/timetracker/api/delete-worklog', () => ({ deleteWorklog: vi.fn() }))

const onEntriesChanged = vi.fn()

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await callTool({ name, arguments: args }, { onEntriesChanged })
  const text = result.content[0]!.text
  return { isError: result.isError, text, data: result.isError ? undefined : JSON.parse(text) }
}

const details = { description: '', projectKey: null, issueKey: null, tagIds: [] }

describe('MCP tools', () => {
  beforeEach(async () => {
    await getRunningTimeEntry() // runs migrations on first use
    mockDb.current!.sqlite.exec(
      'DELETE FROM time_entries; DELETE FROM jira_projects; DELETE FROM timetracker_tags',
    )
    vi.clearAllMocks()
  })

  it('lists tools with JSON schemas', async () => {
    const { tools } = listTools()
    const create = tools.find((tool) => tool.name === 'create_time_entry')!
    expect(create.inputSchema).toMatchObject({ type: 'object', required: ['startedAt', 'endedAt'] })
    expect(create.inputSchema).not.toHaveProperty('$schema')
  })

  it('creates, updates, lists and deletes entries in local time', async () => {
    const created = await call('create_time_entry', {
      startedAt: '2026-11-23T09:00',
      endedAt: '2026-11-23T10:30',
      issueKey: 'PROJ-12',
      description: 'Review',
    })
    expect(created.data).toMatchObject({ durationMinutes: 90, project: 'PROJ', isPushed: false })
    expect(created.data.startedAt).toMatch(/^2026-11-23T09:00:00[+-]/)
    expect(onEntriesChanged).toHaveBeenCalled()

    const updated = await call('update_time_entry', {
      id: created.data.id,
      endedAt: '2026-11-23T11:00',
    })
    expect(updated.data).toMatchObject({ durationMinutes: 120, description: 'Review' })

    const listed = await call('list_time_entries', {
      from: '2026-11-23',
      to: '2026-11-24',
      issueKey: 'PROJ-12',
    })
    expect(listed.data).toMatchObject({ count: 1, totalMinutes: 120 })

    expect((await call('delete_time_entry', { id: created.data.id })).data).toMatchObject({
      worklogDeleted: false,
    })
    expect(await getTimeEntry({ id: created.data.id })).toBeNull()
  })

  it('refuses invalid input and edits of pushed entries', async () => {
    expect(
      await call('create_time_entry', { startedAt: 'yesterday', endedAt: '2026-11-23T10:00' }),
    ).toMatchObject({
      isError: true,
      text: expect.stringContaining('Not an ISO 8601'),
    })
    expect(
      (
        await call('create_time_entry', {
          startedAt: '2026-11-23T10:00',
          endedAt: '2026-11-23T09:00',
        })
      ).text,
    ).toMatch(/after startedAt/)

    const entry = await createTimeEntry({
      ...details,
      startedAt: new Date(2026, 10, 23, 9),
      endedAt: new Date(2026, 10, 23, 10),
    })
    expect(
      (await call('update_time_entry', { id: entry.id, endedAt: '2026-11-23T08:00' })).text,
    ).toMatch(/end after it starts/)
    await markTimeEntrySynced({ id: entry.id, jiraWorklogId: '10042' })
    expect((await call('update_time_entry', { id: entry.id, description: 'x' })).text).toMatch(
      /already pushed/,
    )
  })

  it('checks tags against the synced cache', async () => {
    mockDb.current!.sqlite.exec(
      "INSERT INTO timetracker_tags (id, name, archived) VALUES (3, 'Dev', 0)",
    )
    const range = { startedAt: '2026-11-23T09:00', endedAt: '2026-11-23T10:00' }
    expect((await call('create_time_entry', { ...range, tagIds: [3] })).isError).toBe(false)
    expect((await call('create_time_entry', { ...range, tagIds: [3, 9] })).text).toMatch(
      /Unknown tag ids 9/,
    )
  })

  it('deletes the worklog of a pushed entry first, and keeps the entry when that fails', async () => {
    const entry = await createTimeEntry({
      ...details,
      startedAt: new Date(2026, 10, 23, 9),
      endedAt: new Date(2026, 10, 23, 10),
    })
    await markTimeEntrySynced({ id: entry.id, jiraWorklogId: '10042' })

    vi.mocked(deleteWorklog).mockRejectedValueOnce(new Error('offline'))
    expect((await call('delete_time_entry', { id: entry.id })).text).toMatch(
      /entry is kept: offline/,
    )
    expect(await getTimeEntry({ id: entry.id })).not.toBeNull()

    expect((await call('delete_time_entry', { id: entry.id })).data).toMatchObject({
      worklogDeleted: true,
    })
    expect(deleteWorklog).toHaveBeenLastCalledWith({ jiraWorklogId: '10042' })
  })

  it('starts and stops the timer', async () => {
    const { data } = await call('start_timer', { issueKey: 'PROJ-1', description: 'Coding' })
    expect(data.started).toMatchObject({ isRunning: true, issueKey: 'PROJ-1' })
    expect((await call('stop_timer')).data).toMatchObject({ id: data.started.id, isRunning: false })
    expect((await call('stop_timer')).text).toMatch(/No timer is running/)
  })

  it('summarizes time per day, project and tag, clipped to the range', async () => {
    await createTimeEntry({
      ...details,
      issueKey: 'WEB-1',
      tagIds: [3],
      startedAt: new Date(2026, 10, 22, 23),
      endedAt: new Date(2026, 10, 23, 1),
    })
    const { data } = await call('summarize_time', { from: '2026-11-23', to: '2026-11-25' })
    expect(data).toMatchObject({
      totalMinutes: 60,
      days: [
        { date: '2026-11-23', minutes: 60 },
        { date: '2026-11-24', minutes: 0 },
      ],
      projects: [{ key: 'WEB', minutes: 60 }],
      issues: [{ issueKey: 'WEB-1', minutes: 60 }],
      tags: [{ id: 3, minutes: 60 }],
    })
  })

  it('runs read-only SQL', async () => {
    await createTimeEntry({
      ...details,
      startedAt: new Date(2026, 10, 23, 9),
      endedAt: new Date(2026, 10, 23, 10),
    })
    const { data } = await call('run_sql', { sql: 'SELECT count(*) AS n FROM time_entries' })
    expect(data).toEqual({ columns: ['n'], rows: [[1]], truncated: false })
    expect((await call('run_sql', { sql: 'DELETE FROM time_entries' })).isError).toBe(true)
  })

  it('rejects unknown tools as a protocol error', async () => {
    await expect(callTool({ name: 'nope' }, { onEntriesChanged })).rejects.toBeInstanceOf(
      McpRpcError,
    )
  })
})
