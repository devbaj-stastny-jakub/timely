import { useMutation, useQueryClient } from '@tanstack/react-query'
import { and, eq, isNull } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'

import type { TimeEntryDetails } from '../types'

import { timeEntriesKeys } from './query-keys'

export type UpdateTimeEntryInput = { id: string } & Partial<
  TimeEntryDetails & { startedAt: Date; endedAt: Date }
>

export async function updateTimeEntry({ id, ...patch }: UpdateTimeEntryInput) {
  if (patch.startedAt && patch.endedAt && patch.endedAt <= patch.startedAt) {
    throw new Error('An entry must end after it starts')
  }
  // A pushed entry is a Jira worklog now; changing it here would silently diverge.
  const [entry] = await db
    .update(timeEntries)
    .set(patch)
    .where(and(eq(timeEntries.id, id), isNull(timeEntries.jiraWorklogId)))
    .returning()
  if (!entry) throw new Error('The entry is gone or already pushed to Jira')
  return entry
}

export const useUpdateTimeEntry = (config?: MutationConfig<typeof updateTimeEntry>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: updateTimeEntry,
    // Awaited so `variables` can stand in for the entry until the refetched list has it.
    onSuccess: async (...args) => {
      await queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      await config?.onSuccess?.(...args)
    },
  })
}
