const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Timetracker's `workDate` (`yyyy-MM-dd`) and `workStartTime` (`HH:mm`), in local time, which the
 * client sends as `x-timezone`.
 */
export const toWorkDateTime = (date: Date) => ({
  workDate: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
  workStartTime: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
})
