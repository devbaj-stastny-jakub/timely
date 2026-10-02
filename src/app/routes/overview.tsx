import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { getJiraProjectsQueryOptions, useJiraProjects } from '@/features/jira/api/get-projects'
import { getProjectColorsQueryOptions } from '@/features/time-entries/api/get-project-colors'
import { getTimeEntriesQueryOptions } from '@/features/time-entries/api/get-time-entries'
import { MonthOverview } from '@/features/time-entries/components/month-overview'
import {
  addMonths,
  fromIsoMonth,
  monthRange,
  startOfMonth,
  toIsoMonth,
} from '@/features/time-entries/utils/calendar'
import {
  getTimetrackerTagsQueryOptions,
  useTimetrackerTags,
} from '@/features/timetracker/api/get-tags'

const searchSchema = z.object({
  /** The shown month as `YYYY-MM`; the current month when absent. */
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
})

const monthStartOf = (month: string | undefined) => (month ? fromIsoMonth(month) : startOfMonth())

export const Route = createFileRoute('/overview')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: ({ context: { queryClient }, deps }) => {
    const monthStart = monthStartOf(deps.month)
    return Promise.all([
      queryClient.ensureQueryData(getTimeEntriesQueryOptions(monthRange(monthStart))),
      // The previous month, to compare with.
      queryClient.ensureQueryData(
        getTimeEntriesQueryOptions(monthRange(addMonths(monthStart, -1))),
      ),
      queryClient.ensureQueryData(getProjectColorsQueryOptions()),
      queryClient.ensureQueryData(getJiraProjectsQueryOptions()),
      // Past entries may carry since-archived tags.
      queryClient.ensureQueryData(getTimetrackerTagsQueryOptions({ includeArchived: true })),
    ])
  },
  component: OverviewPage,
})

function OverviewPage() {
  const { month } = Route.useSearch()
  const navigate = Route.useNavigate()
  const projects = useJiraProjects().data ?? []
  const tags = useTimetrackerTags({ includeArchived: true }).data ?? []

  return (
    <MonthOverview
      monthStart={monthStartOf(month)}
      onMonthStartChange={(monthStart) =>
        void navigate({
          search: {
            month:
              monthStart.getTime() === startOfMonth().getTime()
                ? undefined
                : toIsoMonth(monthStart),
          },
        })
      }
      projects={projects}
      tags={tags}
    />
  )
}
