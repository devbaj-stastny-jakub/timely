import { sql } from 'drizzle-orm'
import { index, integer, sqliteTableCreator, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

// camelCase in TypeScript, snake_case in SQLite.
const sqliteTable = sqliteTableCreator((name) => name, 'snake_case')

const timestamps = {
  createdAt: integer({ mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer({ mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
}

export const timeEntries = sqliteTable(
  'time_entries',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    /** Jira project key. Optional, like everything but the time range: filled in later is fine. */
    projectKey: text(),
    issueKey: text(),
    description: text().notNull().default(''),
    /** Everit Timetracker tag ids (`timetracker_tags.id`, which is replaced on sync, so no FK). */
    tagIds: text({ mode: 'json' })
      .$type<number[]>()
      .notNull()
      .default(sql`'[]'`),
    startedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    /** `null` while the timer is running. */
    endedAt: integer({ mode: 'timestamp_ms' }),
    /** Set once the entry has been pushed to Jira as a worklog. */
    jiraWorklogId: text(),
    syncedAt: integer({ mode: 'timestamp_ms' }),
    ...timestamps,
  },
  (table) => [
    index('time_entries_started_at_idx').on(table.startedAt),
    // At most one running timer.
    uniqueIndex('time_entries_single_running_idx')
      .on(sql`(${table.endedAt} IS NULL)`)
      .where(sql`${table.endedAt} IS NULL`),
  ],
)

/** Local copy of the Jira projects visible to the user, replaced on every sync. */
export const jiraProjects = sqliteTable('jira_projects', {
  /** Jira's numeric project id, as a string like the REST API returns it. */
  id: text().primaryKey(),
  key: text().notNull().unique(),
  name: text().notNull(),
  projectTypeKey: text(),
  avatarUrl: text(),
  /** `avatarUrl` downloaded as a `data:` URL at sync; the URL itself needs Jira credentials. */
  avatar: text(),
})

/** Local copy of Everit Timetracker worklog tags, replaced on every sync. */
export const timetrackerTags = sqliteTable('timetracker_tags', {
  id: integer().primaryKey(),
  name: text().notNull(),
  description: text().notNull().default(''),
  colorIndex: integer(),
  archived: integer({ mode: 'boolean' }).notNull(),
})

/** Bookkeeping for each cached remote resource, see src/lib/sync-state.ts. */
export const syncState = sqliteTable('sync_state', {
  resource: text().primaryKey(),
  /** Last successful sync. */
  syncedAt: integer({ mode: 'timestamp_ms' }),
  lastAttemptAt: integer({ mode: 'timestamp_ms' }).notNull(),
  /** Message of the last attempt's failure; `null` once a sync succeeds. */
  lastError: text(),
})
