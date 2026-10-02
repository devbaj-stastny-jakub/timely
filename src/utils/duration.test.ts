import { describe, expect, it } from 'vitest'

import { durationSeconds, formatClock, formatDuration } from './duration'

describe('duration', () => {
  it('computes whole seconds between timestamps', () => {
    expect(
      durationSeconds(new Date('2026-09-30T08:00:00.000Z'), new Date('2026-09-30T09:30:15.900Z')),
    ).toBe(5415)
  })

  it('never returns negative durations', () => {
    expect(
      durationSeconds(new Date('2026-09-30T09:00:00.000Z'), new Date('2026-09-30T08:00:00.000Z')),
    ).toBe(0)
  })

  it('formats a human duration', () => {
    expect(formatDuration(3725)).toBe('1h 02m')
    expect(formatDuration(300)).toBe('5m')
  })

  it('formats a stopwatch clock', () => {
    expect(formatClock(3725)).toBe('1:02:05')
    expect(formatClock(59)).toBe('0:00:59')
  })
})
