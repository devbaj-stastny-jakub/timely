import { describe, expect, it } from 'vitest'

import { toWorkDateTime } from './to-work-date-time'

describe('toWorkDateTime', () => {
  it('formats local date and time', () => {
    expect(toWorkDateTime(new Date(2026, 0, 5, 9, 7, 30))).toEqual({
      workDate: '2026-01-05',
      workStartTime: '09:07',
    })
  })
})
