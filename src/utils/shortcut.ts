// Keyboard shortcuts as accelerator strings, e.g. `Control+Alt+KeyT`: what
// `@tauri-apps/plugin-global-shortcut` registers. The key is a `KeyboardEvent.code`, so the
// shortcut follows the physical key whatever the layout and Option-produced characters.

const modifiers = [
  { name: 'Control', symbol: '⌃', pressed: (event: KeyboardEventLike) => event.ctrlKey },
  { name: 'Alt', symbol: '⌥', pressed: (event: KeyboardEventLike) => event.altKey },
  { name: 'Shift', symbol: '⇧', pressed: (event: KeyboardEventLike) => event.shiftKey },
  { name: 'Command', symbol: '⌘', pressed: (event: KeyboardEventLike) => event.metaKey },
] as const

const namedKeys: Record<string, string> = {
  Space: 'Space',
  Enter: '↩',
  Tab: '⇥',
  Backspace: '⌫',
  Delete: '⌦',
  Home: '↖',
  End: '↘',
  PageUp: '⇞',
  PageDown: '⇟',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backquote: '`',
}

const functionKey = /^F([1-9]|1\d|2[0-4])$/

/** Label of a supported `KeyboardEvent.code`, `undefined` for any other key. */
function keyLabel(code: string): string | undefined {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (functionKey.test(code)) return code
  return namedKeys[code]
}

export type KeyboardEventLike = Pick<
  KeyboardEvent,
  'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'
>

/**
 * The shortcut a key press makes, or `null` while it is not one yet (a lone modifier, an
 * unsupported key) or would get in the way of typing: every key but F1–F24 needs ⌃, ⌥ or ⌘.
 */
export function shortcutFromEvent(event: KeyboardEventLike): string | null {
  if (!keyLabel(event.code)) return null
  const held = modifiers.filter((modifier) => modifier.pressed(event))
  const typesText = held.every((modifier) => modifier.name === 'Shift')
  if (typesText && !functionKey.test(event.code)) return null
  return [...held.map((modifier) => modifier.name), event.code].join('+')
}

/** Symbols of the modifiers held in `event`, e.g. `['⌃', '⌥']`: a shortcut being typed. */
export const heldModifierKeys = (event: KeyboardEventLike) =>
  modifiers.filter((modifier) => modifier.pressed(event)).map(({ symbol }) => symbol)

/** `Control+Alt+KeyT` → `['⌃', '⌥', 'T']`, in the order macOS menus show them. */
export function shortcutKeys(shortcut: string): string[] {
  const parts = shortcut.split('+')
  const key = parts.at(-1) ?? ''
  return [
    ...modifiers.filter((modifier) => parts.includes(modifier.name)).map(({ symbol }) => symbol),
    keyLabel(key) ?? key,
  ]
}

/** `Control+Alt+KeyT` → `⌃⌥T` */
export const formatShortcut = (shortcut: string) => shortcutKeys(shortcut).join('')
