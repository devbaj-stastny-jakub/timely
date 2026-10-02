/** Calendar entries start and end on this grid. */
export const SLOT_MINUTES = 15
const DAY_MINUTES = 24 * 60

type Range = { startedAt: Date; endedAt: Date }

/** A pointer position on the week grid: day column 0–6 (Monday first) and minutes into that day. */
export type GridPoint = { day: number; minutes: number }

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** `day` + `minutes` of wall-clock time; overflowing minutes roll into the following days. */
export const atMinutes = (day: Date, minutes: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes)

export const addDays = (day: Date, days: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + days)

export const startOfDay = (date: Date) => addDays(date, 0)

/** Monday of the week containing `date`. */
export const startOfWeek = (date: Date = new Date()) => addDays(date, -((date.getDay() + 6) % 7))

export const weekDays = (weekStart: Date) =>
  Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))

export const weekRange = (weekStart: Date) => ({ from: weekStart, to: addDays(weekStart, 7) })

export const startOfMonth = (date: Date = new Date()) =>
  new Date(date.getFullYear(), date.getMonth(), 1)

export const addMonths = (monthStart: Date, months: number) =>
  new Date(monthStart.getFullYear(), monthStart.getMonth() + months, 1)

export const monthDays = (monthStart: Date) =>
  Array.from({ length: addDays(addMonths(monthStart, 1), -1).getDate() }, (_, index) =>
    addDays(monthStart, index),
  )

export const monthRange = (monthStart: Date) => ({ from: monthStart, to: addMonths(monthStart, 1) })

export const isSameDay = (a: Date, b: Date) => startOfDay(a).getTime() === startOfDay(b).getTime()

/** `2026-09-28`, in local time. */
export const toIsoDate = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')

export function fromIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, day)
}

/** `2026-09`, in local time. */
export const toIsoMonth = (date: Date) => toIsoDate(date).slice(0, 7)

export const fromIsoMonth = (value: string) => fromIsoDate(`${value}-01`)

/** Wall-clock minutes since local midnight (fractional). */
export const wallMinutes = (date: Date) =>
  date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60

/** Wall-clock minutes since `weekStart`, so DST days still map to 24 grid hours. */
function weekMinutes(weekStart: Date, date: Date) {
  const days = Math.round((startOfDay(date).getTime() - weekStart.getTime()) / 86_400_000)
  return days * DAY_MINUTES + wallMinutes(date)
}

const pointMinutes = ({ day, minutes }: GridPoint) => day * DAY_MINUTES + minutes

const snap = (minutes: number) => Math.round(minutes / SLOT_MINUTES) * SLOT_MINUTES

/**
 * Range drawn from `anchor` to `current` within the anchor's day: every slot the pointer touched,
 * so a plain click is one slot.
 */
export function drawRange(weekStart: Date, anchor: GridPoint, current: GridPoint): Range {
  const lastSlot = DAY_MINUTES / SLOT_MINUTES - 1
  const slotAt = (minutes: number) => clamp(Math.floor(minutes / SLOT_MINUTES), 0, lastSlot)
  const [from, to] = [slotAt(anchor.minutes), slotAt(current.minutes)].sort((a, b) => a - b) as [
    number,
    number,
  ]
  const day = addDays(weekStart, anchor.day)
  return {
    startedAt: atMinutes(day, from * SLOT_MINUTES),
    endedAt: atMinutes(day, (to + 1) * SLOT_MINUTES),
  }
}

/** `range` dragged by the point grabbed at `grab`, start snapped to the grid, duration kept. */
export function moveRange(weekStart: Date, range: Range, grab: GridPoint, current: GridPoint) {
  const grabOffset = pointMinutes(grab) - weekMinutes(weekStart, range.startedAt)
  const startedAt = atMinutes(weekStart, snap(pointMinutes(current) - grabOffset))
  const duration = range.endedAt.getTime() - range.startedAt.getTime()
  return { startedAt, endedAt: new Date(startedAt.getTime() + duration) }
}

/** `range` with one edge dragged to `current`, snapped, never shorter than a slot. */
export function resizeRange(
  weekStart: Date,
  range: Range,
  edge: 'start' | 'end',
  current: GridPoint,
): Range {
  const target = snap(pointMinutes(current))
  if (edge === 'end') {
    const min = weekMinutes(weekStart, range.startedAt) + SLOT_MINUTES
    return { startedAt: range.startedAt, endedAt: atMinutes(weekStart, Math.max(target, min)) }
  }
  const max = weekMinutes(weekStart, range.endedAt) - SLOT_MINUTES
  return { startedAt: atMinutes(weekStart, Math.min(target, max)), endedAt: range.endedAt }
}

const snapDate = (date: Date) => atMinutes(startOfDay(date), snap(wallMinutes(date)))

/** A timer's raw range with both ends on the nearest slot, never shorter than a slot. */
export function snapRange(range: Range): Range {
  const startedAt = snapDate(range.startedAt)
  const endedAt = snapDate(range.endedAt)
  const min = atMinutes(startedAt, wallMinutes(startedAt) + SLOT_MINUTES)
  return { startedAt, endedAt: endedAt < min ? min : endedAt }
}

export const isSameRange = (a: Range, b: Range) =>
  a.startedAt.getTime() === b.startedAt.getTime() && a.endedAt.getTime() === b.endedAt.getTime()

/** Part of `range` on `day`, in wall-clock minutes (0–1440), or `null` if they don't overlap. */
export function daySegment(day: Date, range: Range) {
  const next = addDays(day, 1)
  if (range.startedAt >= next || range.endedAt <= day) return null
  return {
    start: range.startedAt <= day ? 0 : wallMinutes(range.startedAt),
    end: range.endedAt >= next ? DAY_MINUTES : wallMinutes(range.endedAt),
  }
}

/**
 * Side-by-side columns for overlapping items, like calendar apps: each group of transitively
 * overlapping items is split into as many columns as it needs.
 */
export function layoutColumns<T extends { start: number; end: number }>(items: T[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  const placed: (T & { column: number; columns: number })[] = []
  let group: typeof placed = []
  let columnEnds: number[] = []
  let groupEnd = -Infinity

  const closeGroup = () => {
    for (const item of group) item.columns = columnEnds.length
    group = []
    columnEnds = []
  }

  for (const item of sorted) {
    if (item.start >= groupEnd) closeGroup()
    let column = columnEnds.findIndex((end) => end <= item.start)
    if (column === -1) column = columnEnds.length
    columnEnds[column] = item.end
    groupEnd = group.length === 0 ? item.end : Math.max(groupEnd, item.end)
    const entry = { ...item, column, columns: 1 }
    group.push(entry)
    placed.push(entry)
  }
  closeGroup()
  return placed
}
