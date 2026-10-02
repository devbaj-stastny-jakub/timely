import { cn } from 'cn'
import {
  ChartColumnIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { useNow } from '@/hooks/use-now'
import { formatDuration } from '@/utils/duration'

import { useProjectColors } from '../api/get-project-colors'
import { useTimeEntries } from '../api/get-time-entries'
import type { ProjectOption, TagOption } from '../types'
import { addMonths, monthRange, startOfDay, startOfMonth, weekDays } from '../utils/calendar'
import { monthStats, type ProjectTotal } from '../utils/stats'

import {
  BreakdownRow,
  ColumnChart,
  Legend,
  SegmentsTooltip,
  ShareStrip,
  type Column,
  type Segment,
} from './overview-charts'

type Series = Omit<Segment, 'seconds'>

/** Per `projectColorSlots` slot, matching the calendar. */
const seriesColors = [
  'bg-series-1',
  'bg-series-2',
  'bg-series-3',
  'bg-series-4',
  'bg-series-5',
  'bg-series-6',
]
const noProjectSeries: Series = { id: 'none', label: 'No project', color: 'bg-muted-foreground/25' }

/** Each project in its own color, the one it has everywhere else. */
function projectSeries(totals: ProjectTotal[], colorSlots: Record<string, number>) {
  const seriesOf = (key: string | null): Series =>
    key === null
      ? noProjectSeries
      : { id: key, label: key, color: seriesColors[colorSlots[key] ?? 0]! }
  return { seriesOf, legend: totals.map((total) => seriesOf(total.key)) }
}

const toSegments = (totals: ProjectTotal[], seriesOf: (key: string | null) => Series) =>
  totals.map(({ key, seconds }) => ({ ...seriesOf(key), seconds }))

const monthName = (date: Date) => date.toLocaleDateString(undefined, { month: 'long' })
const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6
const pad = (value: number) => String(value).padStart(2, '0')

type MonthOverviewProps = {
  /** First day of the shown month. */
  monthStart: Date
  onMonthStartChange: (monthStart: Date) => void
  projects: ProjectOption[]
  tags: TagOption[]
}

/** Where the month's time went: per day, project, tag, issue, hour, and weekday. */
export function MonthOverview({
  monthStart,
  onMonthStartChange,
  projects,
  tags,
}: MonthOverviewProps) {
  const now = useNow({ intervalMs: 60_000 })
  const colorSlots = useProjectColors().data ?? {}
  const previousStart = addMonths(monthStart, -1)
  const entries = useTimeEntries(monthRange(monthStart)).data ?? []
  const previousEntries = useTimeEntries(monthRange(previousStart)).data ?? []
  const stats = monthStats(entries, monthStart, now)
  const previous = monthStats(previousEntries, previousStart, now)

  const today = startOfDay(new Date(now))
  const currentMonth = startOfMonth(today)
  const isCurrentMonth = monthStart.getTime() === currentMonth.getTime()
  const title = monthStart.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

  const header = (
    <div className="flex items-center gap-2">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <div className="ml-auto flex items-center gap-1">
        <Button
          variant="outline"
          size="sm"
          disabled={isCurrentMonth}
          onClick={() => onMonthStartChange(currentMonth)}
        >
          This month
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous month"
          onClick={() => onMonthStartChange(previousStart)}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next month"
          disabled={monthStart >= currentMonth}
          onClick={() => onMonthStartChange(addMonths(monthStart, 1))}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  )

  if (stats.entryCount === 0) {
    return (
      <OverviewLayout>
        {header}
        <Card>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ChartColumnIcon />
              </EmptyMedia>
              <EmptyTitle>Nothing tracked in {monthName(monthStart)}</EmptyTitle>
              <EmptyDescription>
                Entries you track in the calendar show up here, broken down by project, tag, and
                issue.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      </OverviewLayout>
    )
  }

  const { seriesOf, legend } = projectSeries(stats.projects, colorSlots)
  const projectByKey = new Map(projects.map((project) => [project.key, project]))
  const tagNameById = new Map(tags.map((tag) => [tag.id, tag.name]))

  // So far this month, or the whole of a past one.
  const elapsedDays = stats.days.filter((day) => day.date <= today)
  const activeDays = stats.days.filter((day) => day.seconds > 0)
  const workdays = elapsedDays.filter((day) => !isWeekend(day.date)).length
  const dailyAverage = activeDays.length > 0 ? stats.totalSeconds / activeDays.length : 0
  const bestDay = activeDays.reduce((best, day) => (day.seconds > best.seconds ? day : best))
  // A month in progress is compared with the same days of the previous one.
  const previousSeconds = isCurrentMonth
    ? previous.days.slice(0, today.getDate()).reduce((sum, day) => sum + day.seconds, 0)
    : previous.totalSeconds

  const dayColumns: Column[] = stats.days.map((day) => {
    const segments = toSegments(day.projects, seriesOf)
    const isToday = day.date.getTime() === today.getTime()
    return {
      key: day.date.getTime(),
      label: day.date.getDate(),
      segments,
      isMuted: isWeekend(day.date),
      labelClassName: isToday ? 'font-medium text-primary' : undefined,
      tooltip: (
        <SegmentsTooltip
          title={day.date.toLocaleDateString(undefined, {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
          })}
          segments={segments}
        />
      ),
    }
  })

  return (
    <OverviewLayout>
      {header}

      <Card>
        <CardContent className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 @xl:grid-cols-4">
            <Stat
              label="Tracked"
              value={formatDuration(stats.totalSeconds)}
              detail={
                previousSeconds > 0 && (
                  <Change
                    seconds={stats.totalSeconds - previousSeconds}
                    against={previousStart.toLocaleDateString(undefined, { month: 'short' })}
                    title={`Compared with ${isCurrentMonth ? `the first ${today.getDate()} days of ` : ''}${monthName(previousStart)}`}
                  />
                )
              }
            />
            <Stat
              label="Active days"
              value={activeDays.length}
              detail={workdays > 0 ? `of ${workdays} workdays` : undefined}
            />
            <Stat
              label="Daily average"
              value={formatDuration(dailyAverage)}
              detail="per active day"
            />
            <Stat
              label="Longest day"
              value={formatDuration(bestDay.seconds)}
              detail={bestDay.date.toLocaleDateString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
            />
          </div>

          <div className="flex flex-col gap-3">
            <ColumnChart
              columns={dayColumns}
              reference={{ seconds: dailyAverage, label: `avg ${formatDuration(dailyAverage)}` }}
            />
            <div className="pl-10">
              <Legend segments={legend} />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 @2xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Projects</CardTitle>
            <CardDescription>
              {stats.projects.length === 1
                ? 'One project this month.'
                : `${stats.projects.length} projects this month.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ShareStrip segments={toSegments(stats.projects, seriesOf)} />
            <ul className="flex flex-col gap-3">
              {stats.projects.map(({ key, seconds }) => {
                const project = key === null ? undefined : projectByKey.get(key)
                return (
                  <BreakdownRow
                    key={key ?? ''}
                    label={
                      key === null ? (
                        <span className="text-muted-foreground italic">No project</span>
                      ) : (
                        <>
                          {project?.avatar ? (
                            <img
                              src={project.avatar}
                              alt=""
                              className="size-4 shrink-0 rounded-sm"
                            />
                          ) : (
                            <span className="size-4 shrink-0 rounded-sm bg-muted" />
                          )}
                          <span className="font-medium">{key}</span>
                          {project && (
                            <span className="truncate text-muted-foreground">{project.name}</span>
                          )}
                        </>
                      )
                    }
                    seconds={seconds}
                    share={seconds / stats.totalSeconds}
                    fill={seconds / stats.projects[0]!.seconds}
                    color={seriesOf(key).color}
                  />
                )
              })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tags</CardTitle>
            <CardDescription>An entry counts toward each of its tags.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-3">
              {stats.tags.map(({ id, seconds }) => (
                <BreakdownRow
                  key={id ?? ''}
                  label={
                    id === null ? (
                      <span className="text-muted-foreground italic">Untagged</span>
                    ) : (
                      <span className="truncate font-medium">
                        {tagNameById.get(id) ?? `Tag ${id}`}
                      </span>
                    )
                  }
                  seconds={seconds}
                  share={seconds / stats.totalSeconds}
                  fill={seconds / stats.tags[0]!.seconds}
                  color={id === null ? 'bg-muted-foreground/40' : 'bg-primary'}
                />
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top work</CardTitle>
            <CardDescription>By issue, or by note for entries without one.</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.work.length === 0 ? (
              <p className="text-muted-foreground">No entry has an issue or a note yet.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {stats.work.slice(0, 8).map((work) => (
                  <BreakdownRow
                    key={work.key}
                    label={
                      <>
                        {work.issueKey && (
                          <span className="shrink-0 rounded-sm bg-muted px-1.5 font-mono text-xs leading-5">
                            {work.issueKey}
                          </span>
                        )}
                        <span
                          className={cn('truncate', !work.description && 'text-muted-foreground')}
                        >
                          {work.description || 'No note'}
                        </span>
                      </>
                    }
                    detail={work.entries > 1 ? `${work.entries}×` : undefined}
                    seconds={work.seconds}
                    share={work.seconds / stats.totalSeconds}
                    fill={work.seconds / stats.work[0]!.seconds}
                    color={seriesOf(work.projectKey).color}
                  />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Rhythm</CardTitle>
            <CardDescription>When in the day and week the time went.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <ColumnChart columns={hourColumns(stats.hourSeconds)} height={96} minSeconds={0} />
            <ColumnChart
              columns={weekdayColumns(stats.weekdaySeconds)}
              height={96}
              minSeconds={0}
            />
          </CardContent>
        </Card>
      </div>
    </OverviewLayout>
  )
}

/** Wider than `ContentLayout`, and a container so the cards pair up when there is room. */
const OverviewLayout = ({ children }: { children: ReactNode }) => (
  <div className="@container mx-auto flex max-w-5xl flex-col gap-4 px-5 py-5">{children}</div>
)

function Stat({ label, value, detail }: { label: string; value: ReactNode; detail?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-2xl leading-none font-semibold tracking-tight">{value}</span>
      {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
    </div>
  )
}

/** Signed change against an earlier period; more time is neither good nor bad, so no color. */
function Change({ seconds, against, title }: { seconds: number; against: string; title: string }) {
  const Icon = seconds >= 0 ? TrendingUpIcon : TrendingDownIcon
  return (
    <span className="flex items-center gap-1 whitespace-nowrap" title={title}>
      <Icon className="size-3.5 shrink-0" />
      <span className="tabular-nums">
        {seconds >= 0 ? '+' : '−'}
        {formatDuration(Math.abs(seconds))}
      </span>
      vs {against}
    </span>
  )
}

/** The hours worked in, padded to at least 08–18. */
function hourColumns(hourSeconds: number[]): Column[] {
  const active = hourSeconds.flatMap((seconds, hour) => (seconds > 0 ? [hour] : []))
  const first = Math.min(8, ...active)
  const last = Math.max(17, ...active)
  return hourSeconds.slice(first, last + 1).map((seconds, index) => {
    const hour = first + index
    const segments = [{ id: 'time', label: 'Tracked', color: 'bg-primary', seconds }]
    return {
      key: hour,
      label: hour % 3 === 0 ? pad(hour) : null,
      segments,
      tooltip: (
        <SegmentsTooltip title={`${pad(hour)}:00–${pad(hour + 1)}:00`} segments={segments} />
      ),
    }
  })
}

/** Monday-first, from a real week so the names follow the locale. */
const weekdays = weekDays(new Date(2026, 8, 28))

function weekdayColumns(weekdaySeconds: number[]): Column[] {
  return weekdays.map((day, index) => {
    const segments = [
      { id: 'time', label: 'Tracked', color: 'bg-primary', seconds: weekdaySeconds[index]! },
    ]
    return {
      key: index,
      label: day.toLocaleDateString(undefined, { weekday: 'short' }),
      segments,
      isMuted: isWeekend(day),
      tooltip: (
        <SegmentsTooltip
          title={day.toLocaleDateString(undefined, { weekday: 'long' })}
          segments={segments}
        />
      ),
    }
  })
}
