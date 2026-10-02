import { RotateCcwIcon, XIcon } from 'lucide-react'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Kbd, KbdGroup } from '@/components/ui/kbd'
import { DEFAULT_TIMER_SHORTCUT } from '@/config/constants'
import { globalShortcutsSuspension } from '@/lib/global-shortcut'
import { heldModifierKeys, shortcutFromEvent, shortcutKeys } from '@/utils/shortcut'

import { useSettings } from '../api/get-settings'
import { useUpdateTimerShortcut } from '../api/update-timer-shortcut'

/** Click, then press the new combination. Esc or clicking away cancels. */
export function TimerShortcutPicker() {
  const shortcut = useSettings().data?.timerShortcut ?? ''
  const updateShortcut = useUpdateTimerShortcut({
    onError: (error) => toast.error(`Could not save the shortcut: ${error.message}`),
  })
  const [isRecording, setIsRecording] = useState(false)
  // Modifiers held so far while recording, shown before the combination is complete.
  const [held, setHeld] = useState<string[]>([])

  // Let the current shortcut reach the recorder instead of toggling the timer.
  useEffect(() => {
    if (!isRecording) return
    globalShortcutsSuspension.set(true)
    return () => globalShortcutsSuspension.set(false)
  }, [isRecording])

  const stopRecording = () => {
    setIsRecording(false)
    setHeld([])
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isRecording) return
    event.preventDefault()
    if (event.key === 'Escape') return stopRecording()
    const recorded = shortcutFromEvent(event)
    if (!recorded) return setHeld(heldModifierKeys(event))
    stopRecording()
    if (recorded !== shortcut) updateShortcut.mutate(recorded)
  }

  const keys = isRecording ? held : shortcut ? shortcutKeys(shortcut) : []

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label={isRecording ? 'Press the new shortcut' : 'Change the shortcut'}
          data-recording={isRecording || undefined}
          className="flex h-9 min-w-40 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground transition-[border-color,box-shadow] outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-recording:border-ring data-recording:ring-3 data-recording:ring-ring/30 dark:border-input dark:bg-input/30"
          onClick={() => setIsRecording(true)}
          onKeyDown={onKeyDown}
          onKeyUp={(event) => {
            if (!isRecording) return
            event.preventDefault()
            setHeld(heldModifierKeys(event))
          }}
          onBlur={stopRecording}
        >
          {keys.length > 0 && (
            <KbdGroup>
              {keys.map((key) => (
                <Kbd key={key} className="h-6 min-w-6 text-sm text-foreground">
                  {key}
                </Kbd>
              ))}
            </KbdGroup>
          )}
          {isRecording ? (
            <span className="animate-pulse">{keys.length > 0 ? '…' : 'Press keys…'}</span>
          ) : (
            !shortcut && 'Off — click to set'
          )}
        </button>
        {shortcut !== DEFAULT_TIMER_SHORTCUT && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => updateShortcut.mutate(DEFAULT_TIMER_SHORTCUT)}
          >
            <RotateCcwIcon />
            Reset
          </Button>
        )}
        {shortcut && (
          <Button variant="ghost" size="sm" onClick={() => updateShortcut.mutate('')}>
            <XIcon />
            Turn off
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {isRecording
          ? 'Hold ⌃, ⌥ or ⌘ and press a key. Esc cancels.'
          : 'Click the shortcut to record a new one.'}
      </p>
    </div>
  )
}
