import { useMutation, useQueryClient } from '@tanstack/react-query'

import { SECRET_KEYS } from '@/config/constants'
import type { MutationConfig } from '@/lib/query-client'
import { setSecret } from '@/lib/secrets'
import { writeSettings, type Settings } from '@/lib/settings'

import { settingsKeys } from './get-settings'

export type UpdateSettingsInput = {
  settings: Partial<Settings>
  /** Empty keeps the stored token. */
  jiraApiToken: string
  /** Empty keeps the stored token. */
  timetrackerApiToken: string
}

export async function updateSettings({
  settings,
  jiraApiToken,
  timetrackerApiToken,
}: UpdateSettingsInput) {
  await writeSettings(settings)
  if (jiraApiToken) await setSecret(SECRET_KEYS.jiraApiToken, jiraApiToken)
  if (timetrackerApiToken) await setSecret(SECRET_KEYS.timetrackerApiToken, timetrackerApiToken)
}

export const useUpdateSettings = (config?: MutationConfig<typeof updateSettings>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: updateSettings,
    onSuccess: (...args) => {
      void queryClient.invalidateQueries({ queryKey: settingsKeys.all })
      // Anything fetched with old credentials is stale; mounted queries refetch.
      void queryClient.resetQueries({ queryKey: ['jira'] })
      void queryClient.resetQueries({ queryKey: ['timetracker'] })
      config?.onSuccess?.(...args)
    },
  })
}
