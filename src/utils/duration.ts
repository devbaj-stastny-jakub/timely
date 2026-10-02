const pad = (value: number) => String(value).padStart(2, '0')

export const durationSeconds = (startedAt: Date, endedAt: Date | number) =>
  Math.max(0, Math.floor((new Date(endedAt).getTime() - startedAt.getTime()) / 1000))

/** `3725` → `1h 02m`, `300` → `5m` */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  return hours > 0 ? `${hours}h ${pad(minutes)}m` : `${minutes}m`
}

/** `3725` → `1:02:05`, like a stopwatch. */
export function formatClock(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  return `${hours}:${pad(minutes)}:${pad(totalSeconds % 60)}`
}
