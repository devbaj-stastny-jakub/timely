import { db, syncState } from './db'

/** Remote lists cached in SQLite, and the nightly worklog push. */
export type SyncResource = 'jira-projects' | 'timetracker-tags' | 'timetracker-worklogs'

export type SyncState = typeof syncState.$inferSelect

const DAY_MS = 24 * 60 * 60 * 1000
/** A failed attempt (offline, expired token) is retried after this long. */
export const SYNC_RETRY_MS = 60 * 60 * 1000

export const getSyncState = async (resource: SyncResource): Promise<SyncState | null> =>
  (await db.query.syncState.findFirst({ where: { resource } })) ?? null

const saveSyncState = (state: SyncState) =>
  db.insert(syncState).values(state).onConflictDoUpdate({ target: syncState.resource, set: state })

/** Runs `sync` and records when it last succeeded or why it failed. Rethrows failures. */
export async function trackSync<T>(resource: SyncResource, sync: () => Promise<T>): Promise<T> {
  const previous = await getSyncState(resource)
  const attemptedAt = new Date()
  try {
    const result = await sync()
    await saveSyncState({
      resource,
      syncedAt: attemptedAt,
      lastAttemptAt: attemptedAt,
      lastError: null,
    })
    return result
  } catch (error) {
    await saveSyncState({
      resource,
      syncedAt: previous?.syncedAt ?? null,
      lastAttemptAt: attemptedAt,
      lastError: error instanceof Error ? error.message : String(error),
    })
    throw error
  }
}

/**
 * Daily sync: due once the last success is a day old. A failed attempt (offline, expired token)
 * is retried after an hour rather than on every check.
 */
export function isSyncDue(state: SyncState | null, now = new Date()) {
  if (!state) return true
  const sinceAttempt = now.getTime() - state.lastAttemptAt.getTime()
  if (state.lastError) return sinceAttempt >= SYNC_RETRY_MS
  return !state.syncedAt || now.getTime() - state.syncedAt.getTime() >= DAY_MS
}
