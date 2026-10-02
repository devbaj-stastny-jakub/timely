import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { MutationConfig } from '@/lib/query-client'
import { writeSettings, type Appearance } from '@/lib/settings'

import { settingsKeys, type getSettings } from './get-settings'

export const updateAppearance = (appearance: Appearance) => writeSettings({ appearance })

type SettingsData = Awaited<ReturnType<typeof getSettings>>

export const useUpdateAppearance = (config?: MutationConfig<typeof updateAppearance>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: updateAppearance,
    // Switch the theme right away instead of after the store write.
    onMutate: (appearance) => {
      queryClient.setQueryData<SettingsData>(settingsKeys.all, (settings) =>
        settings ? { ...settings, appearance } : settings,
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: settingsKeys.all }),
  })
}
