import { register, unregister } from '@tauri-apps/plugin-global-shortcut'

// System-wide shortcuts. They take their keys from every app, Timely's own window included, so
// they are suspended while Settings records a new one: otherwise pressing the current shortcut
// there would toggle the timer instead of being recorded.

// Register / unregister calls run one after another: React's StrictMode remounts would otherwise
// race a re-register against the unregister before it.
let queue: Promise<unknown> = Promise.resolve()
const enqueue = <T>(operation: () => Promise<T>) => {
  const result = queue.then(operation)
  queue = result.catch(() => undefined)
  return result
}

/**
 * Calls `onPress` whenever `shortcut` is pressed, anywhere in macOS. Registration fails when the
 * shortcut is invalid or taken by another app. Returns the function that unregisters it.
 */
export function registerGlobalShortcut(
  shortcut: string,
  onPress: () => void,
  onError: (error: unknown) => void,
) {
  const registered = enqueue(() =>
    register(shortcut, (event) => {
      if (event.state === 'Pressed') onPress()
    }),
  )
  registered.catch(onError)
  return () => {
    enqueue(async () => {
      await registered
      await unregister(shortcut)
    }).catch(() => undefined)
  }
}

let suspended = false
const listeners = new Set<() => void>()

/** For `useSyncExternalStore`. */
export const globalShortcutsSuspension = {
  subscribe: (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  isSuspended: () => suspended,
  set: (value: boolean) => {
    suspended = value
    listeners.forEach((listener) => listener())
  },
}
