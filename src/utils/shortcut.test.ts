import { describe, expect, it } from 'vitest'

import { formatShortcut, shortcutFromEvent, shortcutKeys, type KeyboardEventLike } from './shortcut'

const press = (code: string, held: Partial<KeyboardEventLike> = {}): KeyboardEventLike => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...held,
})

describe('shortcutFromEvent', () => {
  it('builds an accelerator from the held modifiers and the physical key', () => {
    expect(shortcutFromEvent(press('KeyT', { ctrlKey: true, altKey: true }))).toBe(
      'Control+Alt+KeyT',
    )
    expect(shortcutFromEvent(press('Space', { metaKey: true, shiftKey: true }))).toBe(
      'Shift+Command+Space',
    )
  })

  it('waits for a non-modifier key', () => {
    expect(shortcutFromEvent(press('ControlLeft', { ctrlKey: true }))).toBeNull()
    expect(shortcutFromEvent(press('MetaRight', { metaKey: true }))).toBeNull()
  })

  it('rejects keys that would just type text', () => {
    expect(shortcutFromEvent(press('KeyT'))).toBeNull()
    expect(shortcutFromEvent(press('KeyT', { shiftKey: true }))).toBeNull()
  })

  it('takes function keys on their own', () => {
    expect(shortcutFromEvent(press('F13'))).toBe('F13')
    expect(shortcutFromEvent(press('F5', { shiftKey: true }))).toBe('Shift+F5')
  })

  it('rejects unsupported keys', () => {
    expect(shortcutFromEvent(press('Numpad1', { ctrlKey: true }))).toBeNull()
    expect(shortcutFromEvent(press('Escape', { ctrlKey: true }))).toBeNull()
  })
})

describe('shortcutKeys', () => {
  it('shows modifiers in macOS order, whatever the stored order', () => {
    expect(shortcutKeys('Command+Shift+Control+Digit1')).toEqual(['⌃', '⇧', '⌘', '1'])
    expect(formatShortcut('Control+Alt+KeyT')).toBe('⌃⌥T')
    expect(formatShortcut('Alt+ArrowUp')).toBe('⌥↑')
  })
})
