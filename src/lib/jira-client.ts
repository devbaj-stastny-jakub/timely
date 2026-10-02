import { fetch } from '@tauri-apps/plugin-http'

import { SECRET_KEYS } from '@/config/constants'

import { getSecret } from './secrets'
import { readSettings } from './settings'

export class JiraError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'JiraError'
    this.status = status
  }
}

type JiraRequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  query?: Record<string, string | number | boolean>
  body?: unknown
}

/**
 * Authenticated request to the configured Jira site; throws `JiraError` on a non-2xx response.
 * `path` may also be an absolute URL on the site, like the avatar URLs Jira hands out.
 */
async function jiraFetch(path: string, options: JiraRequestOptions & { accept: string }) {
  const [settings, token] = await Promise.all([readSettings(), getSecret(SECRET_KEYS.jiraApiToken)])

  if (!settings.jiraSiteUrl || !settings.jiraEmail || !token) {
    throw new JiraError('Jira is not configured. Fill in the connection in Settings.', 0)
  }

  const url = new URL(path, settings.jiraSiteUrl)
  // The Basic credentials must never leave the configured site.
  if (url.origin !== new URL(settings.jiraSiteUrl).origin) {
    throw new JiraError(`Refusing to send Jira credentials to ${url.origin}`, 0)
  }
  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, String(value))
  }

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Basic ${btoa(`${settings.jiraEmail}:${token}`)}`,
      Accept: options.accept,
      'Content-Type': 'application/json',
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })

  if (!response.ok) {
    // Atlassian API tokens expire (max 1 year), so 401 usually means "create a new token".
    const message =
      response.status === 401
        ? 'Jira rejected the credentials. The API token may have expired — create a new one in Settings.'
        : `Jira responded ${response.status}: ${(await response.text()) || response.statusText}`
    throw new JiraError(message, response.status)
  }
  return response
}

/**
 * Jira Cloud REST client, authenticated with Basic `email:api-token` (classic, unscoped token).
 * https://developer.atlassian.com/cloud/jira/platform/basic-auth-for-rest-apis/
 *
 * Requests go through the Rust HTTP client (tauri-plugin-http), so Jira's CORS policy does not apply.
 */
export async function jiraRequest<T>(path: string, options: JiraRequestOptions = {}): Promise<T> {
  const response = await jiraFetch(path, { ...options, accept: 'application/json' })
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/**
 * An image behind Jira's auth (e.g. a project avatar) as a `data:` URL, which an `<img>` can show
 * without credentials.
 */
export async function jiraImageDataUrl(url: string) {
  const response = await jiraFetch(url, { accept: 'image/*' })
  const type = response.headers.get('Content-Type')?.split(';')[0] ?? 'image/png'
  const bytes = new Uint8Array(await response.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:${type};base64,${btoa(binary)}`
}
