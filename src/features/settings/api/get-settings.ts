import { queryOptions, useQuery } from '@tanstack/react-query'

import { SECRET_KEYS } from '@/config/constants'
import { getSecret } from '@/lib/secrets'
import { readSettings } from '@/lib/settings'

export const settingsKeys = {
  all: ['settings'] as const,
}

// The tokens themselves never leave the Keychain for the UI; only whether they are set.
export async function getSettings() {
  const [settings, jiraToken, timetrackerToken] = await Promise.all([
    readSettings(),
    getSecret(SECRET_KEYS.jiraApiToken),
    getSecret(SECRET_KEYS.timetrackerApiToken),
  ])
  const hasJiraApiToken = Boolean(jiraToken)
  return {
    ...settings,
    hasJiraApiToken,
    hasTimetrackerApiToken: Boolean(timetrackerToken),
    /** Site, email and API token are all set, so there is something to connect with. */
    isJiraConfigured: Boolean(settings.jiraSiteUrl && settings.jiraEmail && hasJiraApiToken),
  }
}

export const getSettingsQueryOptions = () =>
  queryOptions({
    queryKey: settingsKeys.all,
    queryFn: getSettings,
  })

export const useSettings = () => useQuery(getSettingsQueryOptions())
