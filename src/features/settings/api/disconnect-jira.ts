import { useMutation, useQueryClient } from '@tanstack/react-query'

import { SECRET_KEYS } from '@/config/constants'
import { db, jiraProjects, syncState, timetrackerTags } from '@/lib/db'
import type { MutationConfig } from '@/lib/query-client'
import { deleteSecret } from '@/lib/secrets'
import { writeSettings } from '@/lib/settings'

import { settingsKeys } from './get-settings'

/**
 * Forgets the Jira and Timetracker connection: both tokens out of the Keychain, site and email
 * cleared, cached projects and tags dropped. Time entries stay.
 */
export async function disconnectJira() {
  await Promise.all([
    deleteSecret(SECRET_KEYS.jiraApiToken),
    deleteSecret(SECRET_KEYS.timetrackerApiToken),
  ])
  await writeSettings({ jiraSiteUrl: '', jiraEmail: '' })
  await db.batch([db.delete(jiraProjects), db.delete(timetrackerTags), db.delete(syncState)])
}

export const useDisconnectJira = (config?: MutationConfig<typeof disconnectJira>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationFn: disconnectJira,
    onSuccess: async (...args) => {
      // Settings first, so the remote queries are disabled before their cache goes away.
      await queryClient.invalidateQueries({ queryKey: settingsKeys.all })
      queryClient.removeQueries({ queryKey: ['jira'] })
      queryClient.removeQueries({ queryKey: ['timetracker'] })
      config?.onSuccess?.(...args)
    },
  })
}
