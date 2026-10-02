import { cn } from 'cn'

/** Progress ring from the app icon (`src-tauri/app-icon.svg`). */
function ProgressRing({ className }: { className?: string }) {
  return (
    <svg viewBox="20 20 60 60" fill="none" strokeLinecap="round" aria-hidden className={className}>
      <circle cx="50" cy="50" r="26" stroke="currentColor" strokeOpacity={0.3} strokeWidth="10" />
      <circle
        cx="50"
        cy="50"
        r="26"
        stroke="currentColor"
        strokeWidth="10"
        strokeDasharray="122.5 200"
        transform="rotate(-90 50 50)"
      />
      <circle cx="50" cy="50" r="5" fill="currentColor" fillOpacity={0.75} />
    </svg>
  )
}

/** Orange tile with the progress ring. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm',
        className,
      )}
    >
      <ProgressRing className="size-5" />
    </span>
  )
}

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark />
      <span className="text-sm font-semibold tracking-tight">Timely</span>
    </div>
  )
}
