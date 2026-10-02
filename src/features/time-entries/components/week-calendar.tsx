import { cn } from 'cn'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent } from '@/components/ui/popover'
import { useNow } from '@/hooks/use-now'
import { formatTime } from '@/utils/date'
import { durationSeconds, formatDuration } from '@/utils/duration'

import { useCreateTimeEntry } from '../api/create-time-entry'
import { useProjectColors } from '../api/get-project-colors'
import { useTimeEntries } from '../api/get-time-entries'
import { useUpdateTimeEntry } from '../api/update-time-entry'
import type { ProjectOption, TagOption, TimeEntry, TimeEntryDetails } from '../types'
import {
  addDays,
  daySegment,
  drawRange,
  isSameDay,
  isSameRange,
  layoutColumns,
  moveRange,
  resizeRange,
  startOfWeek,
  wallMinutes,
  weekDays,
  weekRange,
  type GridPoint,
} from '../utils/calendar'
import { projectKeyOf } from '../utils/project-key'

import { DeleteEntryButton, type DeleteWorklog } from './delete-entry-button'
import { EntryEditor } from './entry-editor'

const HOUR_HEIGHT = 64
const PX_PER_MINUTE = HOUR_HEIGHT / 60
/** Pointer travel before a press on the grid counts as a drag rather than a click. */
const DRAG_THRESHOLD_PX = 4
/** Hour at the top of the grid when the calendar opens. */
const SCROLL_TO_HOUR = 7
/** Days never get narrower than this; below it the grid scrolls sideways, the hours stay pinned. */
const MIN_DAY_WIDTH = '10rem'

type Range = { startedAt: Date; endedAt: Date }
type FinishedEntry = TimeEntry & { endedAt: Date }

type Drag = { origin: { x: number; y: number }; moved: boolean; range: Range } & (
  | { kind: 'draw'; anchor: GridPoint }
  | { kind: 'move'; entry: TimeEntry; initial: Range; grab: GridPoint }
  | { kind: 'resize'; entry: TimeEntry; initial: Range; edge: 'start' | 'end' }
)

/** What the editor popover is open for: a freshly drawn range, or an existing entry. */
type Selection = { kind: 'draft'; range: Range } | { kind: 'entry'; id: string } | null

type Block = { key: string; range: Range } & (
  { kind: 'entry'; entry: TimeEntry } | { kind: 'draft' } | { kind: 'preview'; entry: TimeEntry }
)

const emptyDetails: TimeEntryDetails = {
  description: '',
  projectKey: null,
  issueKey: null,
  tagIds: [],
}

/** Running entries grow with the clock; pushed ones are worklogs. Neither can be dragged. */
const isLocked = (entry: TimeEntry) => entry.endedAt === null || entry.jiraWorklogId !== null

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Per `projectColorSlots` slot. */
const projectColors = [
  'border-l-series-1 bg-series-1/15',
  'border-l-series-2 bg-series-2/15',
  'border-l-series-3 bg-series-3/15',
  'border-l-series-4 bg-series-4/15',
  'border-l-series-5 bg-series-5/15',
  'border-l-series-6 bg-series-6/15',
]

/** The project's color; entries without a project are dashed, as a hint to fill them in. */
function entryColor(entry: TimeEntry, colorSlots: Record<string, number>) {
  if (entry.endedAt === null) return 'border-l-3 border-l-primary bg-primary/15'
  const projectKey = projectKeyOf(entry)
  if (!projectKey) return 'border border-dashed border-muted-foreground/50 bg-muted/50'
  return cn('border-l-3', projectColors[colorSlots[projectKey] ?? 0])
}

function monthTitle(days: Date[]) {
  const first = days[0]!
  const last = days[days.length - 1]!
  const month = (date: Date) => date.toLocaleDateString(undefined, { month: 'long' })
  if (first.getFullYear() !== last.getFullYear()) {
    return `${month(first)} ${first.getFullYear()} – ${month(last)} ${last.getFullYear()}`
  }
  const months =
    first.getMonth() === last.getMonth() ? month(first) : `${month(first)} – ${month(last)}`
  return `${months} ${last.getFullYear()}`
}

const timeZoneLabel = (date: Date) =>
  new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
    .formatToParts(date)
    .find((part) => part.type === 'timeZoneName')?.value

type WeekCalendarProps = {
  /** Monday of the shown week. */
  weekStart: Date
  onWeekStartChange: (weekStart: Date) => void
  projects: ProjectOption[]
  tags: TagOption[]
  /** Extra actions in the editor of a finished entry, composed in by the app layer. */
  renderActions?: (entry: FinishedEntry) => ReactNode
  /** Deletes a pushed entry's worklog along with it. */
  deleteWorklog?: DeleteWorklog
  /**
   * Floats at the bottom of a day's column, over the grid, whatever the scroll position. Given the
   * entries that start that day.
   */
  renderDayOverlay?: (day: Date, entries: TimeEntry[]) => ReactNode
}

/**
 * Week grid of time entries. Drag on empty space to draw an entry (snapped to 15 minutes), drag an
 * entry or its edges to move or resize it, click an entry to edit it.
 */
export function WeekCalendar({
  weekStart,
  onWeekStartChange,
  projects,
  tags,
  renderActions,
  deleteWorklog,
  renderDayOverlay,
}: WeekCalendarProps) {
  const days = weekDays(weekStart)
  const entriesQuery = useTimeEntries(weekRange(weekStart))
  const colorSlots = useProjectColors().data ?? {}
  const now = useNow({ intervalMs: 30_000 })

  const [drag, setDrag] = useState<Drag | null>(null)
  // Mirrors `drag` for the window listeners, which must not act inside a state updater.
  const dragRef = useRef<Drag | null>(null)
  const [selection, setSelection] = useState<Selection>(null)
  const [editorAnchor, setEditorAnchor] = useState<HTMLElement | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  const closeEditor = () => setSelection(null)
  const createEntry = useCreateTimeEntry({
    onError: (error) => toast.error(`Could not create the entry: ${error.message}`),
  })
  const updateEntry = useUpdateTimeEntry({
    onError: (error) => toast.error(`Could not update the entry: ${error.message}`),
  })

  useLayoutEffect(() => {
    // A bit above the hour, so its label clears the sticky day header.
    scrollRef.current?.scrollTo({ top: (SCROLL_TO_HOUR - 0.25) * HOUR_HEIGHT })
  }, [])

  const weekStartTime = weekStart.getTime()
  useLayoutEffect(() => {
    const scroller = scrollRef.current!
    const grid = gridRef.current!
    const today = weekDays(new Date(weekStartTime)).findIndex((day) => isSameDay(day, new Date()))
    if (today < 0) return
    // When the week is wider than the window, center today's column.
    const gutterWidth =
      grid.getBoundingClientRect().left -
      scroller.getBoundingClientRect().left +
      scroller.scrollLeft
    const dayWidth = grid.offsetWidth / 7
    const visibleWidth = scroller.clientWidth - gutterWidth
    scroller.scrollTo({ left: today * dayWidth - (visibleWidth - dayWidth) / 2 })
  }, [weekStartTime])

  const updateDrag = (next: Drag | null) => {
    dragRef.current = next
    setDrag(next)
  }

  const pointAt = (clientX: number, clientY: number): GridPoint => {
    const rect = gridRef.current!.getBoundingClientRect()
    return {
      day: clamp(Math.floor(((clientX - rect.left) / rect.width) * 7), 0, 6),
      minutes: clamp((clientY - rect.top) / PX_PER_MINUTE, 0, 24 * 60),
    }
  }

  const onPointerMove = useEffectEvent((event: PointerEvent) => {
    const current = dragRef.current
    if (!current) return
    if (!current.moved) {
      const distance = Math.hypot(
        event.clientX - current.origin.x,
        event.clientY - current.origin.y,
      )
      if (distance < DRAG_THRESHOLD_PX) return
      if (current.kind !== 'draw' && isLocked(current.entry)) return
      // The editor's anchor is about to be replaced by the drag preview.
      setSelection(null)
    }
    const point = pointAt(event.clientX, event.clientY)
    const range =
      current.kind === 'draw'
        ? drawRange(weekStart, current.anchor, point)
        : current.kind === 'move'
          ? moveRange(weekStart, current.initial, current.grab, point)
          : resizeRange(weekStart, current.initial, current.edge, point)
    updateDrag({ ...current, moved: true, range })
  })

  const onPointerUp = useEffectEvent(() => {
    const current = dragRef.current
    updateDrag(null)
    if (!current) return
    if (current.kind === 'draw') {
      // A plain click while the editor is open only dismisses it, like calendar apps do.
      setSelection(
        current.moved || selection === null ? { kind: 'draft', range: current.range } : null,
      )
    } else if (!current.moved) {
      setSelection({ kind: 'entry', id: current.entry.id })
    } else if (!isSameRange(current.range, current.initial)) {
      updateEntry.mutate({ id: current.entry.id, ...current.range })
    }
  })

  const isDragging = drag !== null
  useEffect(() => {
    if (!isDragging) return
    const cancel = () => updateDrag(null)
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && cancel()
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isDragging])

  const startDraw = (event: ReactPointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    const anchor = pointAt(event.clientX, event.clientY)
    updateDrag({
      kind: 'draw',
      anchor,
      origin: { x: event.clientX, y: event.clientY },
      moved: false,
      range: drawRange(weekStart, anchor, anchor),
    })
  }

  const startEntryDrag = (
    event: ReactPointerEvent,
    entry: TimeEntry,
    range: Range,
    edge?: 'start' | 'end',
  ) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const common = { entry, initial: range, range, origin: { x: event.clientX, y: event.clientY } }
    updateDrag(
      edge
        ? { ...common, kind: 'resize', edge, moved: false }
        : { ...common, kind: 'move', grab: pointAt(event.clientX, event.clientY), moved: false },
    )
  }

  // Until the refetch lands, a dragged entry is shown where it was dropped.
  const pendingUpdate = updateEntry.isPending ? updateEntry.variables : undefined
  const entries = (entriesQuery.data ?? []).map((entry) =>
    pendingUpdate?.id === entry.id ? { ...entry, ...pendingUpdate } : entry,
  )
  const rangeOf = (entry: TimeEntry): Range => ({
    startedAt: entry.startedAt,
    endedAt: entry.endedAt ?? new Date(Math.max(now, entry.startedAt.getTime() + 60_000)),
  })

  const draggedId = drag?.moved && drag.kind !== 'draw' ? drag.entry.id : null
  const entryBlocks: Block[] = entries
    .filter((entry) => entry.id !== draggedId)
    .map((entry) => ({ key: entry.id, kind: 'entry', entry, range: rangeOf(entry) }))
  const overlayBlocks: Block[] = []
  if (drag?.moved) {
    overlayBlocks.push(
      drag.kind === 'draw'
        ? { key: 'preview', kind: 'draft', range: drag.range }
        : { key: 'preview', kind: 'preview', entry: drag.entry, range: drag.range },
    )
  } else if (selection?.kind === 'draft') {
    overlayBlocks.push({ key: 'draft', kind: 'draft', range: selection.range })
  }

  const selectedEntry =
    selection?.kind === 'entry' ? entries.find((entry) => entry.id === selection.id) : undefined
  const isEditorOpen = selection?.kind === 'draft' || selectedEntry !== undefined
  const isAnchor = (block: Block) =>
    selection?.kind === 'draft'
      ? block.kind === 'draft'
      : block.kind === 'entry' && block.entry.id === selectedEntry?.id

  const daySeconds = days.map((day) =>
    entries.reduce((sum, entry) => {
      const segment = daySegment(day, rangeOf(entry))
      return segment ? sum + Math.round((segment.end - segment.start) * 60) : sum
    }, 0),
  )
  const weekSeconds = daySeconds.reduce((sum, seconds) => sum + seconds, 0)
  const nowDate = new Date(now)
  const nowTop = wallMinutes(nowDate) * PX_PER_MINUTE

  const avatarByProjectKey = new Map(projects.map((project) => [project.key, project.avatar]))

  const renderBlock = (
    block: Block,
    day: Date,
    segment: { start: number; end: number },
    column = 0,
    columns = 1,
  ) => {
    const entry = block.kind === 'draft' ? null : block.entry
    const height = (segment.end - segment.start) * PX_PER_MINUTE
    const isCompact = height < 36
    const startsToday = isSameDay(block.range.startedAt, day)
    const endsToday = block.range.endedAt <= addDays(day, 1)
    const canResize = block.kind === 'entry' && !isLocked(block.entry)
    const title =
      block.kind === 'draft' ? 'New entry' : entry!.description || entry!.issueKey || 'Untitled'
    const meta = entry ? (entry.issueKey ?? entry.projectKey) : null
    const timeLabel = `${formatTime(block.range.startedAt)}–${formatTime(block.range.endedAt)}`
    const isActive = block.kind !== 'entry' || (isEditorOpen && isAnchor(block))
    const projectKey = entry && projectKeyOf(entry)
    const avatar = projectKey ? avatarByProjectKey.get(projectKey) : null
    const avatarImage = avatar && (
      <img
        src={avatar}
        alt=""
        draggable={false}
        className={cn(
          'pointer-events-none size-4 shrink-0 rounded-sm',
          isCompact ? 'ml-auto' : 'absolute top-1 right-1',
        )}
      />
    )

    return (
      <div
        key={`${block.key}-${day.getTime()}`}
        ref={isAnchor(block) && startsToday ? setEditorAnchor : undefined}
        className={cn(
          'absolute overflow-hidden rounded-md px-1.5 text-xs leading-tight text-foreground',
          isCompact ? 'flex items-center gap-1.5' : 'py-1',
          avatar && !isCompact && 'pr-6',
          block.kind === 'draft'
            ? 'border border-dashed border-primary bg-primary/15'
            : entryColor(entry!, colorSlots),
          block.kind === 'entry' &&
            (isLocked(block.entry) ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'),
          block.kind === 'preview' && 'cursor-grabbing',
          isActive && 'z-20 shadow-md ring-2 ring-ring',
        )}
        style={{
          top: segment.start * PX_PER_MINUTE,
          height: Math.max(height, 4) - 1,
          left: `calc(${(column / columns) * 100}% + 1px)`,
          width: `calc(${100 / columns}% - 3px)`,
        }}
        onPointerDown={
          block.kind === 'entry'
            ? (event) => startEntryDrag(event, block.entry, block.range)
            : (event) => event.stopPropagation()
        }
      >
        <div className="flex min-w-0 items-center gap-1">
          {entry?.jiraWorklogId && <CheckIcon className="size-3 shrink-0 text-success" />}
          <span className="truncate font-medium">{title}</span>
        </div>
        {isCompact ? (
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {formatTime(block.range.startedAt)}
          </span>
        ) : (
          <>
            {meta && <div className="truncate text-muted-foreground">{meta}</div>}
            <div className="truncate text-muted-foreground tabular-nums">
              {timeLabel}
              {block.kind !== 'entry' && (
                <span className="ml-1 font-medium text-foreground">
                  {formatDuration(durationSeconds(block.range.startedAt, block.range.endedAt))}
                </span>
              )}
            </div>
          </>
        )}
        {avatarImage}
        {canResize && startsToday && (
          <div
            className="absolute inset-x-0 top-0 h-1.5 cursor-ns-resize"
            onPointerDown={(event) => startEntryDrag(event, block.entry, block.range, 'start')}
          />
        )}
        {canResize && endsToday && (
          <div
            className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
            onPointerDown={(event) => startEntryDrag(event, block.entry, block.range, 'end')}
          />
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-md ring-1 ring-foreground/10 select-none">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <h1 className="text-lg font-semibold tracking-tight">{monthTitle(days)}</h1>
        <span className="text-sm text-muted-foreground tabular-nums">
          {formatDuration(weekSeconds)}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={() => onWeekStartChange(startOfWeek())}>
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous week"
            onClick={() => onWeekStartChange(addDays(weekStart, -7))}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next week"
            onClick={() => onWeekStartChange(addDays(weekStart, 7))}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto overscroll-x-contain">
        <div style={{ minWidth: `calc(3.5rem + 7 * ${MIN_DAY_WIDTH})` }}>
          <div className="sticky top-0 z-30 grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b bg-card">
            <div className="sticky left-0 z-10 flex items-end justify-end self-stretch border-r bg-card pr-2 pb-1.5 text-right text-[10px] text-muted-foreground uppercase">
              {timeZoneLabel(nowDate)}
            </div>
            {days.map((day, index) => {
              const isToday = isSameDay(day, nowDate)
              return (
                <div
                  key={day.getTime()}
                  className={cn(
                    'flex flex-col items-center gap-0.5 py-1.5',
                    index > 0 && 'border-l',
                    isToday && 'bg-primary/5',
                  )}
                >
                  <span
                    className={cn('text-sm', isToday ? 'font-medium' : 'text-muted-foreground')}
                  >
                    {day.toLocaleDateString(undefined, { weekday: 'short' })}{' '}
                    <span
                      className={cn(
                        'tabular-nums',
                        isToday && 'rounded-md bg-primary px-1.5 py-0.5 text-primary-foreground',
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </span>
                  <span className="h-4 text-[11px] text-muted-foreground tabular-nums">
                    {daySeconds[index] ? formatDuration(daySeconds[index]) : ''}
                  </span>
                </div>
              )
            })}
          </div>

          <div className="grid grid-cols-[3.5rem_1fr]" style={{ height: 24 * HOUR_HEIGHT }}>
            {/* Above the entries, which slide under it when the grid scrolls sideways. */}
            <div className="sticky left-0 z-25 border-r bg-card">
              {Array.from({ length: 23 }, (_, index) => (
                <span
                  key={index}
                  className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground tabular-nums"
                  style={{ top: (index + 1) * HOUR_HEIGHT }}
                >
                  {String(index + 1).padStart(2, '0')}:00
                </span>
              ))}
              {days.some((day) => isSameDay(day, nowDate)) && (
                <span
                  className="absolute right-1 z-10 -translate-y-1/2 rounded-sm bg-primary px-1 text-[11px] font-medium text-primary-foreground tabular-nums"
                  style={{ top: nowTop }}
                >
                  {formatTime(nowDate)}
                </span>
              )}
            </div>

            <div ref={gridRef} className="relative grid grid-cols-7" onPointerDown={startDraw}>
              {Array.from({ length: 23 }, (_, index) => (
                <div
                  key={index}
                  className="pointer-events-none absolute inset-x-0 border-t"
                  style={{ top: (index + 1) * HOUR_HEIGHT }}
                />
              ))}
              {days.map((day, index) => {
                const segments = entryBlocks.flatMap((block) => {
                  const segment = daySegment(day, block.range)
                  return segment ? [{ ...segment, block }] : []
                })
                const isWeekend = day.getDay() === 0 || day.getDay() === 6
                return (
                  <div
                    key={day.getTime()}
                    className={cn(
                      'relative',
                      index > 0 && 'border-l',
                      isSameDay(day, nowDate) ? 'bg-primary/5' : isWeekend && 'bg-muted/30',
                    )}
                  >
                    {layoutColumns(segments).map(({ block, column, columns, ...segment }) =>
                      renderBlock(block, day, segment, column, columns),
                    )}
                    {overlayBlocks.map((block) => {
                      const segment = daySegment(day, block.range)
                      return segment && renderBlock(block, day, segment)
                    })}
                    {isSameDay(day, nowDate) && (
                      <div
                        className="pointer-events-none absolute inset-x-0 z-10 h-0.5 -translate-y-1/2 bg-primary"
                        style={{ top: nowTop }}
                      >
                        <div className="absolute top-1/2 -left-1 size-2 -translate-y-1/2 rounded-full bg-primary" />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {renderDayOverlay && (
            // Zero height, so it takes no room; pinned to the bottom of the scroll box.
            <div className="pointer-events-none sticky bottom-0 z-30 grid h-0 grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
              <div />
              {days.map((day) => (
                <div key={day.getTime()} className="relative">
                  <div className="absolute inset-x-0 bottom-3 flex justify-center *:pointer-events-auto">
                    {renderDayOverlay(
                      day,
                      entries.filter((entry) => isSameDay(entry.startedAt, day)),
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Popover
        open={isEditorOpen}
        onOpenChange={(open, details) => {
          if (open) return
          // Presses on the grid are handled there: they draw, select, or dismiss.
          const target = details.event.target
          if (details.reason === 'outside-press' && target instanceof Node) {
            if (gridRef.current?.contains(target)) return
          }
          closeEditor()
        }}
      >
        <PopoverContent anchor={editorAnchor} side="right" align="start" className="w-80">
          {selection?.kind === 'draft' && (
            <EntryEditor
              key={`draft-${selection.range.startedAt.getTime()}-${selection.range.endedAt.getTime()}`}
              range={selection.range}
              details={emptyDetails}
              projects={projects}
              tags={tags}
              onSubmit={(details) =>
                createEntry.mutateAsync({ ...selection.range, ...details }).then(closeEditor)
              }
              onCancel={closeEditor}
            />
          )}
          {selectedEntry && (
            <EntryEditor
              key={selectedEntry.id}
              range={selectedEntry}
              details={selectedEntry}
              projects={projects}
              tags={tags}
              readOnly={selectedEntry.jiraWorklogId !== null}
              onSubmit={(details) =>
                updateEntry.mutateAsync({ id: selectedEntry.id, ...details }).then(closeEditor)
              }
              onCancel={closeEditor}
              actions={
                <>
                  <DeleteEntryButton
                    entry={selectedEntry}
                    deleteWorklog={deleteWorklog}
                    onDeleted={closeEditor}
                  />
                  {selectedEntry.endedAt &&
                    renderActions?.({ ...selectedEntry, endedAt: selectedEntry.endedAt })}
                </>
              }
            />
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
