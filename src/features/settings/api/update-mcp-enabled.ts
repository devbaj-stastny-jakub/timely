import { useMutation, useQueryClient } from '@tanstack/react-query'

import type { MutationConfig } from '@/lib/query-client'
import { writeSettings } from '@/lib/settings'

import { settingsKeys, type getSettings } from './get-settings'

/** The server itself is started / stopped by the app layer when the setting changes. */
export const updateMcpEnabled = (mcpEnabled: boolean) => writeSettings({ mcpEnabled })

type SettingsData = Awaited<ReturnType<typeof getSettings>>

export const useUpdateMcpEnabled = (config?: MutationConfig<typeof updateMcpEnabled>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: updateMcpEnabled,
    onMutate: (mcpEnabled) => {
      queryClient.setQueryData<SettingsData>(settingsKeys.all, (settings) =>
        settings ? { ...settings, mcpEnabled } : settings,
      )
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: settingsKeys.all }),
  })
}
