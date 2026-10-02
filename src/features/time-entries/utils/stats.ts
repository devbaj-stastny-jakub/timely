import type { TimeEntry } from '../types'

import { daySegment, monthDays } from './calendar'
import { projectKeyOf } from './project-key'

/** Time on one project; `key` is `null` for entries without a project. */
export type ProjectTotal = { key: string | null; seconds: number }

/** Time on one thing: an issue, or entries sharing a description when they have none. */
export type WorkTotal = {
  key: string
  issueKey: string | null
  projectKey: string | null
  /** The latest non-empty description. */
  description: string
  seconds: number
  entries: number
}

export type MonthStats = {
  totalSeconds: number
  /** Entries with any time inside the month. */
  entryCount: number
  /** One per day of the month, with that day's time per project (largest first). */
  days: { date: Date; seconds: number; projects: ProjectTotal[] }[]
  /** Largest first. */
  projects: ProjectTotal[]
  /** Largest first; `id` is `null` for untagged time. An entry counts toward each of its tags. */
  tags: { id: number | null; seconds: number }[]
  /** Largest first. Entries with neither an issue nor a description are left out. */
  work: WorkTotal[]
  /** Time per hour of the day, 0–23. */
  hourSeconds: number[]
  /** Time per weekday, Monday first. */
  weekdaySeconds: number[]
}

/** `0.25` → `25%`; a sliver that would round to nothing is `<1%`. */
export const formatShare = (share: number) =>
  share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`

const byDuration = <T extends { seconds: number }>(a: T, b: T) => b.seconds - a.seconds

function add<K>(totals: Map<K, number>, key: K, seconds: number) {
  totals.set(key, (totals.get(key) ?? 0) + seconds)
}

const toSorted = <K>(totals: Map<K, number>) =>
  [...totals].map(([key, seconds]) => ({ key, seconds })).sort(byDuration)

/**
 * Where the time of the month starting at `monthStart` went. Entries are clipped to the month, a
 * running one ends at `now`. `entries` newest first, as `getTimeEntries` returns them.
 */
export function monthStats(entries: TimeEntry[], monthStart: Date, now: Date | number): MonthStats {
  const days = monthDays(monthStart)
  const dayProjects = days.map(() => new Map<string | null, number>())
  const projects = new Map<string | null, number>()
  const tags = new Map<number | null, number>()
  const work = new Map<string, WorkTotal>()
  const hourMinutes = Array<number>(24).fill(0)
  const weekdaySeconds = Array<number>(7).fill(0)
  let entryCount = 0

  for (const entry of entries) {
    const range = { startedAt: entry.startedAt, endedAt: entry.endedAt ?? new Date(now) }
    const projectKey = projectKeyOf(entry)
    let seconds = 0

    days.forEach((day, index) => {
      const segment = daySegment(day, range)
      if (!segment) return
      const daySeconds = Math.round((segment.end - segment.start) * 60)
      seconds += daySeconds
      add(dayProjects[index]!, projectKey, daySeconds)
      weekdaySeconds[(day.getDay() + 6) % 7]! += daySeconds
      for (let hour = Math.floor(segment.start / 60); hour * 60 < segment.end; hour++) {
        hourMinutes[hour]! +=
          Math.min(segment.end, (hour + 1) * 60) - Math.max(segment.start, hour * 60)
      }
    })
    if (seconds === 0) continue

    entryCount++
    add(projects, projectKey, seconds)
    const tagIds = [...new Set(entry.tagIds)]
    for (const tagId of tagIds.length > 0 ? tagIds : [null]) add(tags, tagId, seconds)

    const description = entry.description.trim()
    const workKey = entry.issueKey ?? (description && `note:${description.toLowerCase()}`)
    if (workKey) {
      const total = work.get(workKey) ?? {
        key: workKey,
        issueKey: entry.issueKey,
        projectKey,
        description: '',
        seconds: 0,
        entries: 0,
      }
      total.description ||= description
      total.seconds += seconds
      total.entries++
      work.set(workKey, total)
    }
  }

  const dayTotals = days.map((date, index) => {
    const projects = toSorted(dayProjects[index]!)
    return { date, seconds: projects.reduce((sum, project) => sum + project.seconds, 0), projects }
  })

  return {
    totalSeconds: dayTotals.reduce((sum, day) => sum + day.seconds, 0),
    entryCount,
    days: dayTotals,
    projects: toSorted(projects),
    tags: toSorted(tags).map(({ key, seconds }) => ({ id: key, seconds })),
    work: [...work.values()].sort(byDuration),
    hourSeconds: hourMinutes.map((minutes) => Math.round(minutes * 60)),
    weekdaySeconds,
  }
}
