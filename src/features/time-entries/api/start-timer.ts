import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eq } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'

import { getRunningTimeEntry } from './get-running-time-entry'
import { timeEntriesKeys } from './query-keys'
import { stoppedRange } from './stop-timer'

export type StartTimerInput = {
  issueKey: string | null
  description: string
}

export async function startTimer({ issueKey, description }: StartTimerInput) {
  const now = new Date()
  const insert = db
    .insert(timeEntries)
    .values({ issueKey, description, startedAt: now })
    .returning()
  // Only one timer runs at a time (unique index); stop the running one in the same transaction.
  const running = await getRunningTimeEntry()
  if (!running) return (await insert)[0]!
  const [, [entry]] = await db.batch([
    db.update(timeEntries).set(stoppedRange(running, now)).where(eq(timeEntries.id, running.id)),
    insert,
  ])
  return entry!
}

export const useStartTimer = (config?: MutationConfig<typeof startTimer>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: startTimer,
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      config?.onSuccess?.(...args)
    },
  })
}
