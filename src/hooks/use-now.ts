import { useEffect, useState } from 'react'

/** Current timestamp, re-rendering every `intervalMs` while `enabled`. */
export function useNow({ enabled = true, intervalMs = 1000 } = {}) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [enabled, intervalMs])

  return now
}
