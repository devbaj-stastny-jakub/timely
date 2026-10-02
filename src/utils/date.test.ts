import { describe, expect, it } from 'vitest'

import { formatRelativeTime } from './date'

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
