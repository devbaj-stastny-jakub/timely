import { useMutation, useQueryClient } from '@tanstack/react-query'
import { eq } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'

import { timeEntriesKeys } from './query-keys'

export const deleteTimeEntry = ({ id }: { id: string }) =>
  db.delete(timeEntries).where(eq(timeEntries.id, id))

export const useDeleteTimeEntry = (config?: MutationConfig<typeof deleteTimeEntry>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: deleteTimeEntry,
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all })
      config?.onSuccess?.(...args)
    },
  })
}
