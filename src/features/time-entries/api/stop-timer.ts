import { useMutation, useQueryClient } from '@tanstack/react-query'
import { and, eq, isNull } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'

import type { TimeEntry } from '../types'
import { snapRange } from '../utils/calendar'

import { timeEntriesKeys } from './query-keys'

/** Set on a running entry to stop it now, both ends snapped to the calendar grid. */
export const stoppedRange = (entry: Pick<TimeEntry, 'startedAt'>, now = new Date()) =>
  snapRange({ startedAt: entry.startedAt, endedAt: now })

/** Stops the running entry `id` and returns it, or `null` if it was not running anymore. */
export async function stopTimer({ id }: { id: string }) {
  const running = await db.query.timeEntries.findFirst({ where: { id, endedAt: { isNull: true } } })
  if (!running) return null
  const [entry] = await db
    .update(timeEntries)
    .set(stoppedRange(running))
    .where(and(eq(timeEntries.id, id), isNull(timeEntries.endedAt)))
    .returning()
  return entry ?? null
}

export const useStopTimer = (config?: MutationConfig<typeof stopTimer>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: stopTimer,
    onSuccess: async (...args) => {
      await queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      await config?.onSuccess?.(...args)
    },
  })
}
