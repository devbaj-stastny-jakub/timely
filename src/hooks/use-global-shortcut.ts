import { useEffect, useEffectEvent, useSyncExternalStore } from 'react'

import { globalShortcutsSuspension, registerGlobalShortcut } from '@/lib/global-shortcut'

/**
 * Calls `onPress` whenever `shortcut` is pressed anywhere in macOS, while mounted. Empty
 * `shortcut` registers nothing; so does a recording in progress (see `src/lib/global-shortcut.ts`).
 */
export function useGlobalShortcut(
  shortcut: string,
  onPress: () => void,
  onError: (error: unknown) => void,
) {
  const suspended = useSyncExternalStore(
    globalShortcutsSuspension.subscribe,
    globalShortcutsSuspension.isSuspended,
  )
  const handlePress = useEffectEvent(onPress)
  const handleError = useEffectEvent(onError)

  useEffect(() => {
    if (!shortcut || suspended) return
    return registerGlobalShortcut(
      shortcut,
      () => handlePress(),
      (error) => handleError(error),
    )
  }, [shortcut, suspended])
}
