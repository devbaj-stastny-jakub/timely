import { fetch } from '@tauri-apps/plugin-http'

import { SECRET_KEYS, TIMETRACKER_API_URL } from '@/config/constants'

import { getSecret } from './secrets'

export class TimetrackerError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'TimetrackerError'
    this.status = status
  }
}

type TimetrackerRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  query?: Record<string, string | number | boolean>
  body?: unknown
}

/**
 * Everit Timetracker Cloud public REST API, authenticated with a personal API token
 * (Timetracker → My Preferences → REST API). Calls run with the token owner's permissions.
 * https://stagil.atlassian.net/wiki/spaces/TCDS/pages/3148745777/REST+API+Tokens
 */
export async function timetrackerRequest<T>(
  path: string,
  options: TimetrackerRequestOptions = {},
): Promise<T> {
  const token = await getSecret(SECRET_KEYS.timetrackerApiToken)
  if (!token) {
    throw new TimetrackerError(
      'Timetracker is not configured. Add its API token in your profile.',
      0,
    )
  }

  const url = new URL(`${TIMETRACKER_API_URL}${path}`)
  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, String(value))
  }

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      'x-everit-api-key': token,
      // CSRF guard, required on writes; any non-empty value.
      'x-requested-by': 'timely',
      // Work dates and start times are read in this zone (UTC otherwise).
      'x-timezone': Intl.DateTimeFormat().resolvedOptions().timeZone,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })

  if (!response.ok) {
    const message =
      response.status === 401
        ? 'Timetracker rejected the API token. It may have been revoked — create a new one in Timetracker.'
        : response.status === 479
          ? 'Your Timetracker permissions do not allow this. Ask a Timetracker admin.'
          : `Timetracker responded ${response.status}: ${(await response.text()) || response.statusText}`
    throw new TimetrackerError(message, response.status)
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
