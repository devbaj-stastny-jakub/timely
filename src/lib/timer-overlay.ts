import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

// The timer HUD flashed over all apps, see src-tauri/src/overlay.rs and src/overlay.

export type TimerOverlayPayload =
  | { state: 'started' }
  /** `seconds` as logged, i.e. snapped to the calendar grid. */
  | { state: 'stopped'; seconds: number }

/** One showing of the HUD; `id` tells it apart from the one it replaced. */
export type TimerOverlayFlash = { id: number; timer: TimerOverlayPayload }

/** Flashes the HUD on the screen under the mouse. Called from the main window. */
export const showTimerOverlay = (timer: TimerOverlayPayload) =>
  invoke<void>('timer_overlay_show', { timer })

/** Called by the overlay itself once flash `id` has faded out. */
export const hideTimerOverlay = (id: number) => invoke<void>('timer_overlay_hide', { id })

/** Resolves to the unlisten function. */
export const onTimerOverlayShow = (handler: (flash: TimerOverlayFlash) => void) =>
  listen<TimerOverlayFlash>('timer-overlay://show', (event) => handler(event.payload))
