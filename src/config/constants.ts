// Must match `DB_URL` in src-tauri/src/lib.rs and `plugins.sql.preload` in tauri.conf.json.
// Resolves to ~/Library/Application Support/cz.timely.desktop/timely.db
export const DB_URL = 'sqlite:timely.db'

// Non-secret preferences. Same directory as the DB.
export const SETTINGS_STORE_FILE = 'settings.json'

// Keys of secrets stored in the macOS Keychain (service `cz.timely.desktop`).
export const SECRET_KEYS = {
  jiraApiToken: 'jira-api-token',
  timetrackerApiToken: 'timetracker-api-token',
} as const

// Everit Timetracker Cloud public REST API.
export const TIMETRACKER_API_URL = 'https://jttp-cloud.everit.biz/timetracker/api/latest/public'

// Local hour at which the day's ready entries are pushed to Timetracker (while the app runs).
export const AUTO_PUSH_HOUR = 23

// Global shortcut that starts / stops the timer until changed in Settings: ⌃⌥T. Unlikely to clash
// with other apps (⌘⇧T reopens browser tabs, for one).
export const DEFAULT_TIMER_SHORTCUT = 'Control+Alt+KeyT'
