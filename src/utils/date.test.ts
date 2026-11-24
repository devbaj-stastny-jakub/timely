import { describe, expect, it } from 'vitest'

import { formatRelativeTime, parseLocalDateTime, toLocalIsoString } from './date'

describe('formatRelativeTime', () => {
  const now = new Date('2026-09-30T12:00:00.000Z')
  const ago = (ms: number) => new Date(now.getTime() - ms)

  it('rounds to the largest fitting unit', () => {
    expect(formatRelativeTime(ago(30_000), now)).toBe('just now')
    expect(formatRelativeTime(ago(5 * 60_000), now)).toBe('5 minutes ago')
    expect(formatRelativeTime(ago(3 * 3_600_000), now)).toBe('3 hours ago')
    expect(formatRelativeTime(ago(26 * 3_600_000), now)).toBe('yesterday')
  })
})

describe('local ISO 8601', () => {
  it('reads dates without an offset as local time', () => {
    expect(parseLocalDateTime('2026-11-24')).toEqual(new Date(2026, 10, 24))
    expect(parseLocalDateTime('2026-11-24T09:30')).toEqual(new Date(2026, 10, 24, 9, 30))
    expect(parseLocalDateTime('2026-11-24T09:30:00Z')).toEqual(
      new Date(Date.UTC(2026, 10, 24, 9, 30)),
    )
  })

  it('rejects anything else', () => {
    expect(parseLocalDateTime('tomorrow')).toBeNull()
    expect(parseLocalDateTime('2026-13-45')).toBeNull()
    expect(parseLocalDateTime('24.11.2026')).toBeNull()
  })

  it('round-trips through the local ISO string', () => {
    const date = new Date(2026, 10, 24, 9, 30)
    expect(toLocalIsoString(date)).toMatch(/^2026-11-24T09:30:00[+-]\d{2}:\d{2}$/)
    expect(parseLocalDateTime(toLocalIsoString(date))).toEqual(date)
  })
})
