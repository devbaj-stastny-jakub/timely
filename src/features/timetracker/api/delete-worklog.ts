import { timetrackerRequest, TimetrackerError } from '@/lib/timetracker-client'

import type { WorklogOperationResult } from '../types'

/**
 * Deletes a worklog (in Timetracker and Jira) by its Jira worklog id. One that is already gone
 * counts as deleted, so a retry after a half-finished delete goes through.
 * https://stagil.atlassian.net/wiki/spaces/TCDS/pages/3148743795/Worklog+API
 */
export async function deleteWorklog({ jiraWorklogId }: { jiraWorklogId: string }) {
  // Failures come back as 200 with an `error` result.
  const { error } = await timetrackerRequest<WorklogOperationResult>('/worklog', {
    method: 'DELETE',
    query: { jiraWorklogId },
  })
  if (error && error.result !== 'WORKLOG_NOT_FOUND') {
    throw new TimetrackerError(error.message ?? `Timetracker refused: ${error.result}`, 200)
  }
}
