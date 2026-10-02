import { useMutation, useQueryClient } from '@tanstack/react-query'

import { db, timeEntries } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'

import type { TimeEntryDetails } from '../types'

import { timeEntriesKeys } from './query-keys'

export type CreateTimeEntryInput = TimeEntryDetails & { startedAt: Date; endedAt: Date }

/** A finished entry with a known range, e.g. drawn on the calendar. */
export async function createTimeEntry(input: CreateTimeEntryInput) {
  if (input.endedAt <= input.startedAt) throw new Error('An entry must end after it starts')
  const [entry] = await db.insert(timeEntries).values(input).returning()
  return entry!
}

export const useCreateTimeEntry = (config?: MutationConfig<typeof createTimeEntry>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: createTimeEntry,
    // Awaited so `variables` can stand in for the entry until the refetched list has it.
    onSuccess: async (...args) => {
      await queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      await config?.onSuccess?.(...args)
    },
  })
}
