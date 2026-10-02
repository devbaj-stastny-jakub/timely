import { isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useLayoutEffect, useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'
/** What the user picked; `system` follows the macOS appearance (Light / Dark / Auto). */
export type ThemePreference = Theme | 'system'

// Mirrors the stored preference so the first paint uses it before the settings store loads.
const CACHE_KEY = 'theme-preference'

const readCachedPreference = (): ThemePreference => {
  try {
    const cached = localStorage.getItem(CACHE_KEY)
    return cached === 'light' || cached === 'dark' ? cached : 'system'
  } catch {
    return 'system'
  }
}

let preference = readCachedPreference()
const listeners = new Set<() => void>()

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

const subscribe = (onChange: () => void) => {
  const query = darkQuery()
  query.addEventListener('change', onChange)
  listeners.add(onChange)
  return () => {
    query.removeEventListener('change', onChange)
    listeners.delete(onChange)
  }
}

const resolve = (): Theme =>
  preference === 'system' ? (darkQuery().matches ? 'dark' : 'light') : preference

/** The theme in effect, live. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, resolve)

/**
 * Applies `next` (or the cached preference while it loads) as the `.dark` class shadcn's tokens
 * are keyed on, and as the native window appearance so the title bar matches.
 */
export function useApplyTheme(next: ThemePreference | undefined) {
  useLayoutEffect(() => {
    if (next && next !== preference) {
      preference = next
      try {
        localStorage.setItem(CACHE_KEY, next)
      } catch {
        // Only the first paint gets worse.
      }
      for (const listener of listeners) listener()
    }
    if (isTauri()) void getCurrentWindow().setTheme(preference === 'system' ? null : preference)
  }, [next])

  const theme = useTheme()
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
}
