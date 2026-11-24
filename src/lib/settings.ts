import { load, type Store } from '@tauri-apps/plugin-store'
import { z } from 'zod'

import { DEFAULT_TIMER_SHORTCUT, SETTINGS_STORE_FILE } from '@/config/constants'

export const settingsSchema = z.object({
  /** Jira Cloud site, e.g. `https://your-company.atlassian.net`. */
  jiraSiteUrl: z.union([
    z.url({
      protocol: /^https$/,
      hostname: /\.atlassian\.net$/,
      error: 'Use your https://<site>.atlassian.net URL',
    }),
    z.literal(''),
  ]),
  jiraEmail: z.union([z.email(), z.literal('')]),
  /** Light, dark, or follow macOS. */
  appearance: z.enum(['system', 'light', 'dark']),
  /** Starts / stops the timer from anywhere, see `src/utils/shortcut.ts`. Empty when off. */
  timerShortcut: z.string(),
  /** Local MCP server for agents (Claude Code …), see `src/app/mcp`. */
  mcpEnabled: z.boolean(),
})

export type Settings = z.infer<typeof settingsSchema>
export type Appearance = Settings['appearance']

export const DEFAULT_SETTINGS: Settings = {
  jiraSiteUrl: '',
  jiraEmail: '',
  appearance: 'system',
  timerShortcut: DEFAULT_TIMER_SHORTCUT,
  mcpEnabled: false,
}

const SETTINGS_KEY = 'settings'

let storePromise: Promise<Store> | undefined

const getStore = () =>
  (storePromise ??= load(SETTINGS_STORE_FILE, { autoSave: false, defaults: {} }))

export async function readSettings(): Promise<Settings> {
  const store = await getStore()
  const stored = await store.get<Partial<Settings>>(SETTINGS_KEY)
  const parsed = settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...stored })
  return parsed.success ? parsed.data : DEFAULT_SETTINGS
}

/** Merges `patch` into the stored settings. */
export async function writeSettings(patch: Partial<Settings>): Promise<void> {
  const store = await getStore()
  await store.set(SETTINGS_KEY, settingsSchema.parse({ ...(await readSettings()), ...patch }))
  await store.save()
}
