import { useMutation } from '@tanstack/react-query'

import type { MutationConfig } from '@/lib/query-client'
import { timetrackerRequest } from '@/lib/timetracker-client'

import type { TimetrackerWorklog } from '../types'
import { toWorkDateTime } from '../utils/to-work-date-time'

export type CreateWorklogInput = {
  issueKey: string
  startedAt: Date
  durationSeconds: number
  tagIds: number[]
}

/**
 * Creates a Timetracker worklog, which Timetracker also logs in Jira, so tags and the Jira worklog
 * come from one call. No description: Timely's entry titles are local notes.
 * https://stagil.atlassian.net/wiki/spaces/TCDS/pages/3148743795/Worklog+API
 */
export function createWorklog({
  issueKey,
  startedAt,
  durationSeconds,
  tagIds,
}: CreateWorklogInput) {
  return timetrackerRequest<TimetrackerWorklog>('/worklog', {
    method: 'POST',
    body: {
      issueKey,
      ...toWorkDateTime(startedAt),
      // Worklogs are whole minutes, at least one.
      durationInSeconds: Math.max(60, Math.round(durationSeconds / 60) * 60),
      worklogTagIds: tagIds,
      attributes: [],
    },
  })
}

export const useCreateWorklog = (config?: MutationConfig<typeof createWorklog>) =>
  useMutation({ ...config, mutationFn: createWorklog })
