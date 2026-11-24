import { z } from 'zod'

import { getJiraProjects } from '@/features/jira/api/get-projects'
import { getSettings } from '@/features/settings/api/get-settings'
import { createTimeEntry } from '@/features/time-entries/api/create-time-entry'
import { deleteTimeEntry } from '@/features/time-entries/api/delete-time-entry'
import { getRunningTimeEntry } from '@/features/time-entries/api/get-running-time-entry'
import { getTimeEntries } from '@/features/time-entries/api/get-time-entries'
import { getTimeEntry } from '@/features/time-entries/api/get-time-entry'
import { startTimer } from '@/features/time-entries/api/start-timer'
import { stopTimer } from '@/features/time-entries/api/stop-timer'
import { updateTimeEntry } from '@/features/time-entries/api/update-time-entry'
import type { TimeEntry } from '@/features/time-entries/types'
import { addDays, startOfDay, toIsoDate } from '@/features/time-entries/utils/calendar'
import { projectKeyOf } from '@/features/time-entries/utils/project-key'
import { pushableFrom } from '@/features/time-entries/utils/pushable'
import { deleteWorklog } from '@/features/timetracker/api/delete-worklog'
import { getTimetrackerTags } from '@/features/timetracker/api/get-tags'
import { queryReadonly } from '@/lib/db'
import { parseLocalDateTime, toLocalIsoString } from '@/utils/date'
import { durationSeconds } from '@/utils/duration'

import { pushWorklogs } from '../push-worklogs'

// The tools agents get over MCP (src-tauri/src/mcp.rs). Each one goes through the same feature
// functions as the UI, so the app's rules (one running timer, no edits of pushed entries, the
// worklog deleted with its entry, today / yesterday only for pushing) hold for agents too.

export type ToolAnnotations = {
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  /** Talks to Jira / Timetracker, not just the local database. */
  openWorldHint?: boolean
}

export type Tool = {
  name: string
  title: string
  description: string
  input: z.ZodObject
  annotations: ToolAnnotations
  /** Whether the time entries shown in the window need refetching afterwards. */
  changesEntries: boolean
  run: (input: never) => Promise<unknown>
}

const defineTool = <Input extends z.ZodObject>(tool: {
  name: string
  title: string
  description: string
  input: Input
  annotations: ToolAnnotations
  changesEntries?: boolean
  run: (input: z.output<Input>) => Promise<unknown>
}): Tool => ({ changesEntries: false, ...tool })

/** Thrown for a call the app refuses; the agent sees the message. */
export class ToolError extends Error {}

// ---- Inputs ----

const dateTime = (description: string) =>
  z
    .string()
    .describe(
      `${description}. ISO 8601; without an offset it is local time, e.g. 2026-11-24T09:30 or 2026-11-24 (midnight).`,
    )
    .transform((value, context) => {
      const date = parseLocalDateTime(value)
      if (date) return date
      context.addIssue({ code: 'custom', message: `Not an ISO 8601 date or time: ${value}` })
      return z.NEVER
    })

const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/

const details = {
  description: z
    .string()
    .describe('What was done. A local note: it is not sent to Jira with the worklog.'),
  issueKey: z
    .string()
    .regex(ISSUE_KEY, 'A Jira issue key like PROJ-123')
    .nullable()
    .describe('Jira issue key, e.g. PROJ-123. Needed for the entry to be pushed as a worklog.'),
  projectKey: z
    .string()
    .nullable()
    .describe(
      'Jira project key (see list_projects). Optional when issueKey is set: the project is read from it.',
    ),
  tagIds: z.array(z.int()).describe('Timetracker tag ids (see list_tags).'),
}

/** Refuses project keys and tag ids the synced caches don't know, as the UI pickers would. */
async function checkDetails({
  projectKey,
  tagIds,
}: {
  projectKey?: string | null
  tagIds?: number[]
}) {
  if (projectKey) {
    const projects = await getJiraProjects()
    if (projects.length > 0 && !projects.some((project) => project.key === projectKey)) {
      throw new ToolError(`Unknown project ${projectKey}; see list_projects`)
    }
  }
  if (tagIds?.length) {
    const known = new Set(
      (await getTimetrackerTags({ includeArchived: true })).map((tag) => tag.id),
    )
    const unknown = tagIds.filter((id) => !known.has(id))
    if (known.size > 0 && unknown.length > 0) {
      throw new ToolError(`Unknown tag ids ${unknown.join(', ')}; see list_tags`)
    }
  }
}

// ---- Outputs ----

const minutes = (seconds: number) => Math.round(seconds / 60)

function presentEntry(entry: TimeEntry, now = new Date()) {
  return {
    id: entry.id,
    startedAt: toLocalIsoString(entry.startedAt),
    endedAt: entry.endedAt && toLocalIsoString(entry.endedAt),
    isRunning: entry.endedAt === null,
    durationMinutes: minutes(durationSeconds(entry.startedAt, entry.endedAt ?? now)),
    description: entry.description,
    issueKey: entry.issueKey,
    projectKey: entry.projectKey,
    /** `projectKey`, or the project of `issueKey`. */
    project: projectKeyOf(entry),
    tagIds: entry.tagIds,
    isPushed: entry.jiraWorklogId !== null,
    jiraWorklogId: entry.jiraWorklogId,
    pushedAt: entry.syncedAt && toLocalIsoString(entry.syncedAt),
  }
}

async function requireEntry(id: string) {
  const entry = await getTimeEntry({ id })
  if (!entry) throw new ToolError(`No time entry ${id}`)
  return entry
}

const MAX_LISTED = 1000
const MAX_SUMMARY_DAYS = 400

const range = {
  from: dateTime('Start of the range (inclusive)'),
  to: dateTime('End of the range (exclusive)'),
}

function checkRange({ from, to }: { from: Date; to: Date }) {
  if (to <= from) throw new ToolError('`to` must be after `from`')
}

// ---- Tools ----

export const tools: Tool[] = [
  defineTool({
    name: 'get_status',
    title: 'Status',
    description:
      'Current local time and time zone, the running timer, which integrations are set up, and the rules for entries. Call first to orient yourself.',
    input: z.object({}),
    annotations: { readOnlyHint: true },
    run: async () => {
      const now = new Date()
      const [settings, running] = await Promise.all([getSettings(), getRunningTimeEntry()])
      return {
        now: toLocalIsoString(now),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        runningTimer: running && presentEntry(running, now),
        jira: { isConfigured: settings.isJiraConfigured, siteUrl: settings.jiraSiteUrl || null },
        timetracker: { isConfigured: settings.hasTimetrackerApiToken },
        rules: [
          'At most one timer runs at a time; starting one stops the other.',
          'The calendar uses a 15-minute grid; stopped timers snap to it.',
          'An entry is pushable once it is finished, has an issueKey and is not pushed yet.',
          `Only entries started today or yesterday (from ${toIsoDate(pushableFrom(now))}) can be pushed; never future ones.`,
          'Ready entries are pushed automatically every night at 23:00 while the app runs.',
          'Pushed entries cannot be edited. Deleting one deletes its Jira worklog too, unless keepWorklog.',
        ],
      }
    },
  }),

  defineTool({
    name: 'list_time_entries',
    title: 'List time entries',
    description:
      'Time entries overlapping [from, to), oldest first, including a running timer. Optional filters narrow the list.',
    input: z.object({
      ...range,
      issueKey: z.string().optional().describe('Only entries of this issue.'),
      project: z.string().optional().describe('Only entries of this project key.'),
      search: z
        .string()
        .optional()
        .describe('Only entries whose description contains this (case-insensitive).'),
      isPushed: z.boolean().optional().describe('Only pushed (true) or not yet pushed (false).'),
    }),
    annotations: { readOnlyHint: true },
    run: async ({ from, to, issueKey, project, search, isPushed }) => {
      checkRange({ from, to })
      const now = new Date()
      const needle = search?.toLocaleLowerCase()
      const entries = (await getTimeEntries({ from, to }))
        .filter(
          (entry) =>
            (issueKey === undefined || entry.issueKey === issueKey) &&
            (project === undefined || projectKeyOf(entry) === project) &&
            (needle === undefined || entry.description.toLocaleLowerCase().includes(needle)) &&
            (isPushed === undefined || (entry.jiraWorklogId !== null) === isPushed),
        )
        .reverse()
      return {
        count: entries.length,
        totalMinutes: minutes(
          entries.reduce((sum, e) => sum + durationSeconds(e.startedAt, e.endedAt ?? now), 0),
        ),
        entries: entries.slice(0, MAX_LISTED).map((entry) => presentEntry(entry, now)),
        truncated: entries.length > MAX_LISTED,
      }
    },
  }),

  defineTool({
    name: 'get_time_entry',
    title: 'Get a time entry',
    description: 'One time entry by id.',
    input: z.object({ id: z.string() }),
    annotations: { readOnlyHint: true },
    run: async ({ id }) => presentEntry(await requireEntry(id)),
  }),

  defineTool({
    name: 'summarize_time',
    title: 'Summarize time',
    description:
      'Where the time in [from, to) went: total, per day, per project, per issue and per tag (an entry counts toward each of its tags). Entries are clipped to the range; a running timer counts until now.',
    input: z.object(range),
    annotations: { readOnlyHint: true },
    run: async ({ from, to }) => {
      checkRange({ from, to })
      const days: Date[] = []
      for (let day = startOfDay(from); day < to; day = addDays(day, 1)) days.push(day)
      if (days.length > MAX_SUMMARY_DAYS) {
        throw new ToolError(`At most ${MAX_SUMMARY_DAYS} days at once`)
      }
      const now = Date.now()
      const [entries, projects, tags] = await Promise.all([
        getTimeEntries({ from, to }),
        getJiraProjects(),
        getTimetrackerTags({ includeArchived: true }),
      ])
      const overlap = (start: number, end: number, a: number, b: number) =>
        Math.max(0, Math.min(end, b) - Math.max(start, a)) / 1000

      const perDay = new Map<string, number>()
      const perProject = new Map<string | null, number>()
      const perIssue = new Map<string, { seconds: number; description: string; entries: number }>()
      const perTag = new Map<number | null, number>()
      const add = <K>(map: Map<K, number>, key: K, seconds: number) =>
        map.set(key, (map.get(key) ?? 0) + seconds)
      let total = 0

      for (const entry of entries) {
        const start = entry.startedAt.getTime()
        const end = entry.endedAt?.getTime() ?? now
        const seconds = overlap(start, end, from.getTime(), to.getTime())
        if (seconds === 0) continue
        total += seconds
        for (const day of days) {
          const daySeconds = overlap(
            start,
            end,
            Math.max(day.getTime(), from.getTime()),
            Math.min(addDays(day, 1).getTime(), to.getTime()),
          )
          if (daySeconds > 0) add(perDay, toIsoDate(day), daySeconds)
        }
        add(perProject, projectKeyOf(entry), seconds)
        if (entry.issueKey) {
          const issue = perIssue.get(entry.issueKey) ?? { seconds: 0, description: '', entries: 0 }
          perIssue.set(entry.issueKey, {
            seconds: issue.seconds + seconds,
            // `entries` are newest first: keep the latest non-empty description.
            description: issue.description || entry.description,
            entries: issue.entries + 1,
          })
        }
        for (const tagId of entry.tagIds.length > 0 ? entry.tagIds : [null]) {
          add(perTag, tagId, seconds)
        }
      }

      const projectNames = new Map(projects.map((project) => [project.key, project.name]))
      const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]))
      const byMinutes = (a: { minutes: number }, b: { minutes: number }) => b.minutes - a.minutes
      return {
        from: toLocalIsoString(from),
        to: toLocalIsoString(to),
        totalMinutes: minutes(total),
        days: days.map((day) => ({
          date: toIsoDate(day),
          minutes: minutes(perDay.get(toIsoDate(day)) ?? 0),
        })),
        projects: [...perProject]
          .map(([key, seconds]) => ({
            key,
            name: (key && projectNames.get(key)) ?? null,
            minutes: minutes(seconds),
          }))
          .sort(byMinutes),
        issues: [...perIssue]
          .map(([issueKey, issue]) => ({
            issueKey,
            description: issue.description,
            entries: issue.entries,
            minutes: minutes(issue.seconds),
          }))
          .sort(byMinutes),
        tags: [...perTag]
          .map(([id, seconds]) => ({
            id,
            name: id === null ? '(untagged)' : (tagNames.get(id) ?? null),
            minutes: minutes(seconds),
          }))
          .sort(byMinutes),
      }
    },
  }),

  defineTool({
    name: 'create_time_entry',
    title: 'Create a time entry',
    description:
      'Adds a finished entry for a known time range, like drawing one on the calendar. Everything but the range is optional and can be filled in later.',
    input: z.object({
      startedAt: dateTime('When the work started'),
      endedAt: dateTime('When the work ended; after startedAt'),
      description: details.description.default(''),
      issueKey: details.issueKey.default(null),
      projectKey: details.projectKey.default(null),
      tagIds: details.tagIds.default([]),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    changesEntries: true,
    run: async (input) => {
      if (input.endedAt <= input.startedAt) throw new ToolError('endedAt must be after startedAt')
      await checkDetails(input)
      return presentEntry(await createTimeEntry(input))
    },
  }),

  defineTool({
    name: 'update_time_entry',
    title: 'Update a time entry',
    description:
      'Changes the given fields of an entry; others stay. Pass null to clear issueKey or projectKey. Setting endedAt on the running timer stops it there. Entries already pushed to Jira cannot be changed.',
    input: z.object({
      id: z.string(),
      startedAt: dateTime('New start').optional(),
      endedAt: dateTime('New end').optional(),
      description: details.description.optional(),
      issueKey: details.issueKey.optional(),
      projectKey: details.projectKey.optional(),
      tagIds: details.tagIds.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    changesEntries: true,
    run: async ({ id, ...patch }) => {
      const entry = await requireEntry(id)
      if (entry.jiraWorklogId) {
        throw new ToolError('This entry is already pushed to Jira and cannot be changed')
      }
      const startedAt = patch.startedAt ?? entry.startedAt
      const endedAt = patch.endedAt ?? entry.endedAt
      if (endedAt && endedAt <= startedAt) throw new ToolError('The entry must end after it starts')
      await checkDetails(patch)
      return presentEntry(await updateTimeEntry({ id, ...patch }))
    },
  }),

  defineTool({
    name: 'delete_time_entry',
    title: 'Delete a time entry',
    description:
      'Deletes an entry. For one already pushed, its worklog is deleted in Timetracker and Jira first (if that fails, the entry is kept), unless keepWorklog is true.',
    input: z.object({
      id: z.string(),
      keepWorklog: z
        .boolean()
        .default(false)
        .describe('Remove a pushed entry from Timely only, leaving its Jira worklog.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    changesEntries: true,
    run: async ({ id, keepWorklog }) => {
      const entry = await requireEntry(id)
      const deletesWorklog = entry.jiraWorklogId !== null && !keepWorklog
      if (deletesWorklog) {
        try {
          await deleteWorklog({ jiraWorklogId: entry.jiraWorklogId! })
        } catch (error) {
          throw new ToolError(
            `Could not delete the worklog, so the entry is kept: ${(error as Error).message}`,
          )
        }
      }
      await deleteTimeEntry({ id })
      return { deleted: presentEntry(entry), worklogDeleted: deletesWorklog }
    },
  }),

  defineTool({
    name: 'start_timer',
    title: 'Start the timer',
    description: 'Starts a timer now. A timer already running is stopped first.',
    input: z.object({
      description: details.description.default(''),
      issueKey: details.issueKey.default(null),
      projectKey: details.projectKey.optional(),
      tagIds: details.tagIds.optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    changesEntries: true,
    run: async ({ description, issueKey, projectKey, tagIds }) => {
      await checkDetails({ projectKey, tagIds })
      const previous = await getRunningTimeEntry()
      let entry = await startTimer({ issueKey, description })
      if (projectKey !== undefined || tagIds !== undefined) {
        entry = await updateTimeEntry({ id: entry.id, projectKey, tagIds })
      }
      const stopped = previous && (await getTimeEntry({ id: previous.id }))
      return { started: presentEntry(entry), stopped: stopped && presentEntry(stopped) }
    },
  }),

  defineTool({
    name: 'stop_timer',
    title: 'Stop the timer',
    description: 'Stops the running timer now; both ends snap to the 15-minute grid.',
    input: z.object({}),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    changesEntries: true,
    run: async () => {
      const running = await getRunningTimeEntry()
      if (!running) throw new ToolError('No timer is running')
      const stopped = await stopTimer({ id: running.id })
      if (!stopped) throw new ToolError('The timer was already stopped')
      return presentEntry(stopped)
    },
  }),

  defineTool({
    name: 'push_worklogs',
    title: 'Push worklogs to Jira',
    description:
      'Pushes ready entries (finished, with an issueKey, not pushed yet, started today or yesterday) to Jira as worklogs through Timetracker, like the Push button. Without filters, pushes all of today and yesterday.',
    input: z.object({
      from: dateTime('Only entries started at or after this').optional(),
      to: dateTime('Only entries started before this').optional(),
      ids: z.array(z.string()).optional().describe('Only these entries.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    changesEntries: true,
    run: async (filter) => {
      if (!(await getSettings()).hasTimetrackerApiToken) {
        throw new ToolError('Timetracker is not set up in Timely, so nothing can be pushed')
      }
      const { pushed, failed } = await pushWorklogs(filter)
      return {
        pushed: pushed.map((entry) => presentEntry(entry)),
        failed: failed.map(({ entry, error }) => ({
          entry: presentEntry(entry),
          error: error.message,
        })),
      }
    },
  }),

  defineTool({
    name: 'list_projects',
    title: 'List Jira projects',
    description: 'Jira projects synced into Timely, for projectKey.',
    input: z.object({
      search: z.string().optional().describe('Only projects whose key or name contains this.'),
    }),
    annotations: { readOnlyHint: true },
    run: async ({ search }) => {
      const needle = search?.toLocaleLowerCase()
      return (await getJiraProjects())
        .filter(
          (project) =>
            needle === undefined ||
            project.key.toLocaleLowerCase().includes(needle) ||
            project.name.toLocaleLowerCase().includes(needle),
        )
        .map(({ key, name }) => ({ key, name }))
    },
  }),

  defineTool({
    name: 'list_tags',
    title: 'List Timetracker tags',
    description: 'Timetracker worklog tags synced into Timely, for tagIds.',
    input: z.object({
      includeArchived: z
        .boolean()
        .default(false)
        .describe('Also archived tags, which older entries may still use.'),
    }),
    annotations: { readOnlyHint: true },
    run: async ({ includeArchived }) =>
      (await getTimetrackerTags({ includeArchived })).map(
        ({ id, name, description, archived }) => ({
          id,
          name,
          description,
          archived,
        }),
      ),
  }),

  defineTool({
    name: 'run_sql',
    title: 'Query the database',
    description: `Runs one read-only SQLite statement (SELECT / WITH) on Timely's database, for questions the other tools don't answer. Writes are rejected; change data through the other tools. Tables:
- time_entries(id, project_key, issue_key, description, tag_ids JSON array, started_at, ended_at NULL while running, jira_worklog_id NULL until pushed, synced_at, created_at, updated_at)
- jira_projects(id, key, name, project_type_key, avatar_url, avatar)
- timetracker_tags(id, name, description, color_index, archived 0/1)
- sync_state(resource, synced_at, last_attempt_at, last_error)
Timestamps are Unix epoch milliseconds (UTC); for local dates use e.g. date(started_at / 1000, 'unixepoch', 'localtime'). Avoid selecting jira_projects.avatar (large data URLs).`,
    input: z.object({
      sql: z.string(),
      params: z
        .array(z.union([z.string(), z.number(), z.boolean(), z.null()]))
        .default([])
        .describe('Values for ? placeholders.'),
      limit: z.int().min(1).max(5000).default(500).describe('Most rows to return.'),
    }),
    annotations: { readOnlyHint: true },
    run: ({ sql, params, limit }) => queryReadonly(sql, params, limit),
  }),
]
