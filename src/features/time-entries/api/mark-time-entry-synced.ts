import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eq } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'

import { timeEntriesKeys } from './query-keys'

export const markTimeEntrySynced = ({ id, jiraWorklogId }: { id: string; jiraWorklogId: string }) =>
  db.update(timeEntries).set({ jiraWorklogId, syncedAt: new Date() }).where(eq(timeEntries.id, id))

export const useMarkTimeEntrySynced = (config?: MutationConfig<typeof markTimeEntrySynced>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: markTimeEntrySynced,
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      config?.onSuccess?.(...args)
    },
  })
}
