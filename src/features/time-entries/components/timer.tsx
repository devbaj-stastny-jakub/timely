import { PlayIcon, SquareIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { useGlobalShortcut } from '@/hooks/use-global-shortcut'
import { useNow } from '@/hooks/use-now'
import { onStatusBarToggleTimer, setStatusBarTimer } from '@/lib/status-bar'
import { showTimerOverlay, type TimerOverlayPayload } from '@/lib/timer-overlay'
import { formatTime } from '@/utils/date'
import { durationSeconds, formatClock } from '@/utils/duration'
import { formatShortcut } from '@/utils/shortcut'

import { useRunningTimeEntry } from '../api/get-running-time-entry'
import { useStartTimer } from '../api/start-timer'
import { useStopTimer } from '../api/stop-timer'
import { useUpdateTimeEntry } from '../api/update-time-entry'
import type { ProjectOption, TagOption, TimeEntry } from '../types'

import { DeleteEntryButton } from './delete-entry-button'
import { EntryEditor } from './entry-editor'

type TimerProps = {
  projects: ProjectOption[]
  tags: TagOption[]
  /** Global shortcut that toggles the timer from anywhere; empty when off. */
  shortcut: string
}

const flashOverlay = (payload: TimerOverlayPayload) =>
  showTimerOverlay(payload).catch((error: unknown) =>
    console.error('Could not show the timer overlay', error),
  )

/**
 * Start / stop stopwatch, mirrored in the macOS menu bar. Stopping snaps the entry to the 15-minute
 * grid and opens its editor, so what it was about can be filled in right away (or later, in the
 * calendar). The global `shortcut` toggles it too, confirmed by a HUD over whatever app is in front.
 */
export function Timer({ projects, tags, shortcut }: TimerProps) {
  const running = useRunningTimeEntry().data ?? null
  const now = useNow({ enabled: running !== null })
  // The entry the editor is open for: the running one, or the one just stopped.
  const [editing, setEditing] = useState<TimeEntry | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)

  const close = () => setEditing(null)
  const startTimer = useStartTimer({
    onError: (error) => toast.error(`Could not start the timer: ${error.message}`),
  })
  const stopTimer = useStopTimer({
    onSuccess: (entry) => setEditing(entry),
    onError: (error) => toast.error(`Could not stop the timer: ${error.message}`),
  })
  const updateEntry = useUpdateTimeEntry({
    onError: (error) => toast.error(`Could not update the entry: ${error.message}`),
  })

  const isPending = startTimer.isPending || stopTimer.isPending
  const toggle = ({ withOverlay = false } = {}) => {
    if (isPending) return
    if (running) {
      stopTimer.mutate(
        { id: running.id },
        {
          onSuccess: (entry) => {
            if (withOverlay && entry?.endedAt)
              void flashOverlay({
                state: 'stopped',
                seconds: durationSeconds(entry.startedAt, entry.endedAt),
              })
          },
        },
      )
    } else {
      startTimer.mutate(
        { issueKey: null, description: '' },
        {
          onSuccess: () => {
            if (withOverlay) void flashOverlay({ state: 'started' })
          },
        },
      )
    }
  }

  const runningSince = running?.startedAt.getTime() ?? null
  useEffect(() => {
    setStatusBarTimer(runningSince === null ? null : new Date(runningSince)).catch(
      (error: unknown) => console.error('Could not update the menu bar timer', error),
    )
  }, [runningSince])

  const onToggleFromStatusBar = useEffectEvent(() => toggle())
  useEffect(() => {
    const unlisten = onStatusBarToggleTimer(() => onToggleFromStatusBar())
    return () => void unlisten.then((stop) => stop())
  }, [])

  useGlobalShortcut(
    shortcut,
    () => toggle({ withOverlay: true }),
    (error) =>
      toast.error(`Could not set up the ${formatShortcut(shortcut)} shortcut: ${String(error)}`),
  )

  const title = running && (running.description || running.issueKey)

  return (
    <div ref={setAnchor} className="flex items-center gap-2 rounded-lg p-1">
      {running ? (
        <>
          <button
            type="button"
            className="flex min-w-0 flex-1 flex-col rounded-md px-1 text-left ring-sidebar-ring outline-hidden hover:bg-sidebar-accent focus-visible:ring-2"
            onClick={() => setEditing(running)}
          >
            <span className="font-mono text-lg font-semibold tabular-nums">
              {formatClock(durationSeconds(running.startedAt, now))}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {title || `Since ${formatTime(running.startedAt)}`}
            </span>
          </button>
          <Button size="icon" aria-label="Stop timer" disabled={isPending} onClick={() => toggle()}>
            {isPending ? <Spinner /> : <SquareIcon className="fill-current" />}
          </Button>
        </>
      ) : (
        <Button variant="outline" className="w-full" disabled={isPending} onClick={() => toggle()}>
          {isPending ? <Spinner /> : <PlayIcon className="fill-current" />}
          Start timer
        </Button>
      )}

      <Popover open={editing !== null} onOpenChange={(open) => !open && close()}>
        <PopoverContent anchor={anchor} side="right" align="start" className="w-80">
          {editing && (
            <EntryEditor
              key={editing.id}
              range={editing}
              details={editing}
              projects={projects}
              tags={tags}
              onSubmit={(details) =>
                updateEntry.mutateAsync({ id: editing.id, ...details }).then(close)
              }
              onCancel={close}
              actions={<DeleteEntryButton entry={editing} onDeleted={close} />}
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
