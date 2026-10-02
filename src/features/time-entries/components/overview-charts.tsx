import { cn } from 'cn'
import type { ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatDuration } from '@/utils/duration'

import { formatShare } from '../utils/stats'

const HOUR = 3600

/** A slice of a stacked mark: what it is, its fill class, and its time. */
export type Segment = { id: string; label: ReactNode; color: string; seconds: number }

/** Column tops round up to whole grid steps, at least a working day. */
function scale(maxSeconds: number, minSeconds: number) {
  const max = Math.max(maxSeconds, minSeconds)
  const step = max <= 10 * HOUR ? 2 * HOUR : max <= 20 * HOUR ? 4 * HOUR : 10 * HOUR
  const top = Math.ceil(max / step) * step
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, index) => index * step) }
}

const hoursLabel = (seconds: number) => `${seconds / HOUR}h`

export type Column = {
  key: string | number
  /** Under the column; `null` leaves the slot empty. */
  label: ReactNode
  segments: Segment[]
  tooltip: ReactNode
  /** A light band behind the column, e.g. weekends. */
  isMuted?: boolean
  labelClassName?: string
}

/**
 * Columns of stacked segments over a gridded hour axis, with a hover tooltip per column. The
 * first segment sits on the baseline.
 */
export function ColumnChart({
  columns,
  height = 160,
  minSeconds = 8 * HOUR,
  reference,
}: {
  columns: Column[]
  height?: number
  minSeconds?: number
  /** A labelled reference line, e.g. the average. */
  reference?: { seconds: number; label: string }
}) {
  const totals = columns.map((column) =>
    column.segments.reduce((sum, segment) => sum + segment.seconds, 0),
  )
  const { top, ticks } = scale(Math.max(0, ...totals), minSeconds)
  const y = (seconds: number) => `${(seconds / top) * 100}%`

  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2">
      <div className="relative" style={{ height }}>
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute right-0 translate-y-1/2 text-[10px] leading-none text-muted-foreground tabular-nums"
            style={{ bottom: y(tick) }}
          >
            {hoursLabel(tick)}
          </span>
        ))}
      </div>

      <div className="relative" style={{ height }}>
        {ticks.map((tick) => (
          <div
            key={tick}
            className={cn('absolute inset-x-0 h-px', tick === 0 ? 'bg-border' : 'bg-border/60')}
            style={{ bottom: y(tick) }}
          />
        ))}
        <div className="absolute inset-0 flex">
          {columns.map((column, index) => (
            <Tooltip key={column.key}>
              <TooltipTrigger
                render={
                  <div
                    className={cn(
                      'group/column flex h-full min-w-0 flex-1 flex-col justify-end px-px outline-hidden',
                      column.isMuted && 'bg-muted/60',
                    )}
                  />
                }
              >
                {totals[index]! > 0 && (
                  <div
                    className="mx-auto flex w-full max-w-6 flex-col-reverse gap-0.5 overflow-hidden rounded-t-[4px] transition-opacity group-hover/column:opacity-80"
                    style={{ height: y(totals[index]!) }}
                  >
                    {column.segments.map((segment) => (
                      <div
                        key={segment.id}
                        className={cn('min-h-px', segment.color)}
                        style={{ flexGrow: segment.seconds, flexBasis: 0 }}
                      />
                    ))}
                  </div>
                )}
              </TooltipTrigger>
              <TooltipContent className="flex-col items-stretch gap-1">
                {column.tooltip}
              </TooltipContent>
            </Tooltip>
          ))}
        </div>
        {reference && reference.seconds > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-foreground/40"
            style={{ bottom: y(reference.seconds) }}
          >
            <span className="absolute right-0 bottom-0.5 rounded-sm bg-card/90 px-1 text-[10px] leading-4 text-muted-foreground tabular-nums">
              {reference.label}
            </span>
          </div>
        )}
      </div>

      <div />
      <div className="flex pt-1.5">
        {columns.map((column) => (
          <span
            key={column.key}
            className={cn(
              'min-w-0 flex-1 text-center text-[10px] leading-4 text-muted-foreground tabular-nums',
              column.labelClassName,
            )}
          >
            {column.label}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Tooltip body: a title, then one line per segment, largest first. */
export function SegmentsTooltip({ title, segments }: { title: ReactNode; segments: Segment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.seconds, 0)
  return (
    <>
      <div className="flex items-baseline justify-between gap-4 font-medium">
        <span>{title}</span>
        <span className="tabular-nums">
          {total > 0 ? formatDuration(total) : 'Nothing tracked'}
        </span>
      </div>
      {segments.length > 1 &&
        segments.map((segment) => (
          <div key={segment.id} className="flex items-center gap-1.5">
            <span className={cn('size-2 shrink-0 rounded-full', segment.color)} />
            <span className="min-w-0 flex-1 truncate">{segment.label}</span>
            <span className="tabular-nums opacity-80">{formatDuration(segment.seconds)}</span>
          </div>
        ))}
    </>
  )
}

/** A row of a ranked breakdown: label, time, share, and a thin bar against the largest row. */
export function BreakdownRow({
  label,
  detail,
  seconds,
  share,
  fill,
  color,
}: {
  label: ReactNode
  detail?: ReactNode
  seconds: number
  /** Of the whole, shown as a percentage. */
  share?: number
  /** Bar length, 0–1. */
  fill: number
  color: string
}) {
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">{label}</div>
        {detail && <span className="shrink-0 text-xs text-muted-foreground">{detail}</span>}
        <span className="w-16 shrink-0 text-right font-medium tabular-nums">
          {formatDuration(seconds)}
        </span>
        {share !== undefined && (
          <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            {formatShare(share)}
          </span>
        )}
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-full rounded-full', color)}
          style={{ width: `${Math.max(fill * 100, 1)}%` }}
        />
      </div>
    </li>
  )
}

/** A 100% bar of the segments, with a 2px gap between them. */
export function ShareStrip({ segments }: { segments: Segment[] }) {
  return (
    <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
      {segments.map((segment) => (
        <div
          key={segment.id}
          className={cn('min-w-0.5', segment.color)}
          style={{ flexGrow: segment.seconds, flexBasis: 0 }}
        />
      ))}
    </div>
  )
}

export function Legend({ segments }: { segments: Omit<Segment, 'seconds'>[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {segments.map((segment) => (
        <li key={segment.id} className="flex items-center gap-1.5">
          <span className={cn('size-2 rounded-full', segment.color)} />
          {segment.label}
        </li>
      ))}
    </ul>
  )
}
