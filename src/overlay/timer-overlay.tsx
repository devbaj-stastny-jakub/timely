import { PlayIcon, SquareIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { hideTimerOverlay, onTimerOverlayShow, type TimerOverlayFlash } from '@/lib/timer-overlay'
import { formatDuration } from '@/utils/duration'

/** How long the badge stays up before it starts leaving. */
const HOLD_MS = 2200

/**
 * "Timer started" / "Timer stopped · 1h 15m" badge. Appears with the show event as just the icon,
 * then widens to its label; after `HOLD_MS` it folds back to the icon and goes, then asks for the
 * window to be hidden. A new flash replaces the one on screen.
 */
export function TimerOverlay() {
  const [flash, setFlash] = useState<TimerOverlayFlash | null>(null)
  const [isLeaving, setIsLeaving] = useState(false)

  useEffect(() => {
    const unlisten = onTimerOverlayShow((next) => {
      setFlash(next)
      setIsLeaving(false)
    })
    return () => void unlisten.then((stop) => stop())
  }, [])

  useEffect(() => {
    if (!flash) return
    const timeout = setTimeout(() => setIsLeaving(true), HOLD_MS)
    return () => clearTimeout(timeout)
  }, [flash])

  if (!flash) return null
  const { timer } = flash

  return (
    <div className="stage">
      <div
        // Remount per flash, so the enter animation replays.
        key={flash.id}
        className="pill"
        data-state={timer.state}
        data-leaving={isLeaving || undefined}
        role="status"
        onAnimationEnd={(event) => {
          if (event.target !== event.currentTarget || event.animationName !== 'pill-out') return
          setFlash(null)
          hideTimerOverlay(flash.id).catch((error: unknown) =>
            console.error('Could not hide the timer overlay', error),
          )
        }}
      >
        <span className="orb">
          {timer.state === 'started' ? (
            <PlayIcon className="orb-icon" fill="currentColor" strokeWidth={0} />
          ) : (
            <SquareIcon className="orb-icon" fill="currentColor" strokeWidth={0} />
          )}
        </span>
        {/* A one-column grid whose track animates from 0 to the label's own width. */}
        <span className="label">
          <span className="label-clip">
            <span className="label-text">
              <span className="title">
                {timer.state === 'started' ? 'Timer started' : 'Timer stopped'}
              </span>
              {timer.state === 'stopped' && (
                <span className="detail">{formatDuration(timer.seconds)}</span>
              )}
            </span>
          </span>
        </span>
      </div>
    </div>
  )
}
