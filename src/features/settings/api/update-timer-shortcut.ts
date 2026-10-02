import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { MutationConfig } from '@/lib/query-client'
import { writeSettings } from '@/lib/settings'

import { settingsKeys, type getSettings } from './get-settings'

/** Empty turns the shortcut off. */
export const updateTimerShortcut = (timerShortcut: string) => writeSettings({ timerShortcut })

type SettingsData = Awaited<ReturnType<typeof getSettings>>

export const useUpdateTimerShortcut = (config?: MutationConfig<typeof updateTimerShortcut>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: updateTimerShortcut,
    // Re-register right away instead of after the store write.
    onMutate: (timerShortcut) => {
      queryClient.setQueryData<SettingsData>(settingsKeys.all, (settings) =>
        settings ? { ...settings, timerShortcut } : settings,
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: settingsKeys.all }),
  })
}
