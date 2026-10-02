import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

// The macOS menu bar item, see src-tauri/src/status_bar.rs.

/** Shows the running timer's elapsed time in the menu bar; `null` hides it. */
export const setStatusBarTimer = (startedAt: Date | null) =>
  invoke<void>('status_bar_set_timer', { startedAt: startedAt?.getTime() ?? null })

/** Start / Stop timer picked in the menu bar. Resolves to the unlisten function. */
export const onStatusBarToggleTimer = (handler: () => void) =>
  listen('status-bar://toggle-timer', handler)
