export const formatTime = (date: Date) =>
  date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

const relativeTimeUnits: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
]

/** "5 minutes ago", "yesterday", or "just now" under a minute. */
export function formatRelativeTime(date: Date, now: Date | number = Date.now()) {
  const diff = date.getTime() - new Date(now).getTime()
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  for (const [unit, ms] of relativeTimeUnits) {
    if (Math.abs(diff) >= ms) return format.format(Math.round(diff / ms), unit)
  }
  return 'just now'
}

export const formatDateTime = (date: Date) =>
  date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const pad2 = (value: number) => String(value).padStart(2, '0')

/** `2026-11-24T09:30:00+01:00`: ISO 8601 in local time, with the offset. */
export function toLocalIsoString(date: Date) {
  const offset = -date.getTimezoneOffset()
  const local = new Date(date.getTime() + offset * 60_000).toISOString().slice(0, 19)
  const sign = offset >= 0 ? '+' : '-'
  return `${local}${sign}${pad2(Math.floor(Math.abs(offset) / 60))}:${pad2(Math.abs(offset) % 60)}`
}

/**
 * Parses ISO 8601. Without an offset it is local time, a bare date included (`2026-11-24` is local
 * midnight, not UTC as `new Date` reads it). `null` when invalid.
 */
export function parseLocalDateTime(value: string) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) {
    const [year, month, day] = dateOnly.slice(1).map(Number) as [number, number, number]
    const date = new Date(year, month - 1, day)
    // `new Date` rolls 2026-13-45 over instead of failing.
    return date.getMonth() === month - 1 && date.getDate() === day ? date : null
  }
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})?$/i.test(value)) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}
