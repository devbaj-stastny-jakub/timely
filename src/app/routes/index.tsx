import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { getJiraProjectsQueryOptions, useJiraProjects } from '@/features/jira/api/get-projects'
import { getProjectColorsQueryOptions } from '@/features/time-entries/api/get-project-colors'
import { getTimeEntriesQueryOptions } from '@/features/time-entries/api/get-time-entries'
import { WeekCalendar } from '@/features/time-entries/components/week-calendar'
import {
  fromIsoDate,
  startOfWeek,
  toIsoDate,
  weekRange,
} from '@/features/time-entries/utils/calendar'
import { deleteWorklog } from '@/features/timetracker/api/delete-worklog'
import {
  getTimetrackerTagsQueryOptions,
  useTimetrackerTags,
} from '@/features/timetracker/api/get-tags'

import { PushDayButton, PushWorklogButton } from './-components/push-worklog-button'

const searchSchema = z.object({
  /** Any day of the shown week as `YYYY-MM-DD`; the current week when absent. */
  week: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
})

const weekStartOf = (week: string | undefined) => startOfWeek(week ? fromIsoDate(week) : new Date())

export const Route = createFileRoute('/')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ week: search.week }),
  loader: ({ context: { queryClient }, deps }) =>
    Promise.all([
      queryClient.ensureQueryData(getTimeEntriesQueryOptions(weekRange(weekStartOf(deps.week)))),
      queryClient.ensureQueryData(getProjectColorsQueryOptions()),
      queryClient.ensureQueryData(getJiraProjectsQueryOptions()),
      queryClient.ensureQueryData(getTimetrackerTagsQueryOptions()),
    ]),
  component: CalendarPage,
})

function CalendarPage() {
  const { week } = Route.useSearch()
  const navigate = Route.useNavigate()
  const projects = useJiraProjects().data ?? []
  const tags = useTimetrackerTags().data ?? []

  return (
    <WeekCalendar
      weekStart={weekStartOf(week)}
      onWeekStartChange={(weekStart) =>
        void navigate({
          search: {
            week:
              weekStart.getTime() === startOfWeek().getTime() ? undefined : toIsoDate(weekStart),
          },
        })
      }
      projects={projects}
      tags={tags}
      renderActions={(entry) => <PushWorklogButton entry={entry} />}
      renderDayOverlay={(_day, entries) => <PushDayButton entries={entries} />}
      deleteWorklog={(jiraWorklogId) => deleteWorklog({ jiraWorklogId })}
    />
  )
}
