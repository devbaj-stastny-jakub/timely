import { describe, expect, it } from 'vitest'

import {
  daySegment,
  drawRange,
  fromIsoDate,
  layoutColumns,
  moveRange,
  resizeRange,
  snapRange,
  startOfWeek,
  toIsoDate,
} from './calendar'

// Monday.
const weekStart = new Date(2026, 8, 28)
const at = (day: number, hours: number, minutes = 0) => new Date(2026, 8, 28 + day, hours, minutes)

describe('week', () => {
  it('starts on Monday', () => {
    expect(startOfWeek(new Date(2026, 8, 30, 16, 18))).toEqual(weekStart)
    expect(startOfWeek(new Date(2026, 9, 4, 23))).toEqual(weekStart) // Sunday
    expect(startOfWeek(weekStart)).toEqual(weekStart)
  })

  it('round-trips ISO dates', () => {
    expect(toIsoDate(weekStart)).toBe('2026-09-28')
    expect(fromIsoDate('2026-09-28')).toEqual(weekStart)
  })
})

describe('drawRange', () => {
  it('covers every 15-minute slot the pointer touched', () => {
    expect(
      drawRange(weekStart, { day: 2, minutes: 9 * 60 + 7 }, { day: 2, minutes: 10 * 60 + 1 }),
    ).toEqual({ startedAt: at(2, 9), endedAt: at(2, 10, 15) })
  })

  it('works upwards, stays on the anchor day, and a click is one slot', () => {
    expect(drawRange(weekStart, { day: 1, minutes: 600 }, { day: 4, minutes: 530 })).toEqual({
      startedAt: at(1, 8, 45),
      endedAt: at(1, 10, 15),
    })
    expect(drawRange(weekStart, { day: 0, minutes: 61 }, { day: 0, minutes: 61 })).toEqual({
      startedAt: at(0, 1),
      endedAt: at(0, 1, 15),
    })
  })

  it('ends at midnight at the bottom of the day', () => {
    expect(
      drawRange(weekStart, { day: 0, minutes: 1430 }, { day: 0, minutes: 1440 }).endedAt,
    ).toEqual(at(1, 0))
  })
})

describe('moveRange', () => {
  const range = { startedAt: at(0, 9), endedAt: at(0, 10, 30) }

  it('snaps the start and keeps the duration, across days', () => {
    // Grabbed 20 minutes in, dropped on Wednesday 14:07.
    expect(
      moveRange(
        weekStart,
        range,
        { day: 0, minutes: 9 * 60 + 20 },
        { day: 2, minutes: 14 * 60 + 7 },
      ),
    ).toEqual({ startedAt: at(2, 13, 45), endedAt: at(2, 15, 15) })
  })

  it('keeps odd durations of timer entries', () => {
    const timed = { startedAt: at(0, 9, 3), endedAt: at(0, 9, 50) }
    const moved = moveRange(weekStart, timed, { day: 0, minutes: 543 }, { day: 0, minutes: 603 })
    expect(moved).toEqual({ startedAt: at(0, 10), endedAt: at(0, 10, 47) })
  })
})

describe('resizeRange', () => {
  const range = { startedAt: at(0, 9), endedAt: at(0, 10) }

  it('snaps the dragged edge', () => {
    expect(resizeRange(weekStart, range, 'end', { day: 0, minutes: 11 * 60 + 8 }).endedAt).toEqual(
      at(0, 11, 15),
    )
    expect(
      resizeRange(weekStart, range, 'start', { day: 0, minutes: 8 * 60 + 20 }).startedAt,
    ).toEqual(at(0, 8, 15))
  })

  it('never goes below one slot', () => {
    expect(resizeRange(weekStart, range, 'end', { day: 0, minutes: 0 }).endedAt).toEqual(
      at(0, 9, 15),
    )
    expect(resizeRange(weekStart, range, 'start', { day: 3, minutes: 0 }).startedAt).toEqual(
      at(0, 9, 45),
    )
  })
})

describe('snapRange', () => {
  it('rounds both ends to the nearest slot', () => {
    expect(snapRange({ startedAt: at(0, 9, 7), endedAt: at(0, 10, 8) })).toEqual({
      startedAt: at(0, 9),
      endedAt: at(0, 10, 15),
    })
    expect(snapRange({ startedAt: at(0, 9, 8), endedAt: at(0, 10, 7) })).toEqual({
      startedAt: at(0, 9, 15),
      endedAt: at(0, 10),
    })
  })

  it('never goes below one slot and rolls over midnight', () => {
    expect(snapRange({ startedAt: at(0, 9, 7), endedAt: at(0, 9, 9) })).toEqual({
      startedAt: at(0, 9),
      endedAt: at(0, 9, 15),
    })
    expect(snapRange({ startedAt: at(0, 23, 53), endedAt: at(0, 23, 58) })).toEqual({
      startedAt: at(1, 0),
      endedAt: at(1, 0, 15),
    })
  })
})

describe('daySegment', () => {
  it('clips a range to the day', () => {
    const overnight = { startedAt: at(0, 22), endedAt: at(1, 1, 30) }
    expect(daySegment(at(0, 0), overnight)).toEqual({ start: 22 * 60, end: 1440 })
    expect(daySegment(at(1, 0), overnight)).toEqual({ start: 0, end: 90 })
    expect(daySegment(at(2, 0), overnight)).toBeNull()
  })
})

describe('layoutColumns', () => {
  it('splits overlapping items into columns per group', () => {
    const layout = layoutColumns([
      { id: 'a', start: 60, end: 180 },
      { id: 'b', start: 120, end: 240 },
      { id: 'c', start: 200, end: 260 },
      { id: 'd', start: 300, end: 360 },
    ])
    const byId = Object.fromEntries(
      layout.map(({ id, column, columns }) => [id, { column, columns }]),
    )
    expect(byId).toEqual({
      a: { column: 0, columns: 2 },
      b: { column: 1, columns: 2 },
      c: { column: 0, columns: 2 },
      d: { column: 0, columns: 1 },
    })
  })
})
