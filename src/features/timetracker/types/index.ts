import type { timetrackerTags } from '@/lib/db'

export type TimetrackerTag = typeof timetrackerTags.$inferSelect

/** `GET /tag` response. */
export type WorklogTagsResponse = {
  worklogTags: {
    id: number
    name: string
    description?: string | null
    colorIndex?: number | null
    archived: boolean
  }[]
}

/** `POST /worklog` response (`CrudWorklog`), the fields used here. */
export type TimetrackerWorklog = {
  worklogId: number
  /** The Jira worklog Timetracker created for it. */
  jiraWorklogId: number
  workDate: string
  workStartTime: string
  durationInSeconds: number
  worklogTagIds: number[]
}

/** Body of the worklog delete (and patch) responses; `error` is `null` on success. */
export type WorklogOperationResult = {
  error: { result: string; message: string | null; worklogId: number } | null
}
