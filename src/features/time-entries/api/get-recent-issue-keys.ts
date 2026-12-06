import { and, desc, isNotNull, max, sql } from 'drizzle-orm'

import { db, timeEntries } from '@/lib/db'

/** Issue keys time was tracked on, most recently tracked first; with `projectKey`, only its issues. */
export async function getRecentIssueKeys({
  projectKey,
  limit,
}: {
  projectKey: string | null
  limit: number
}) {
  const prefix = projectKey && `${projectKey}-`
  const rows = await db
    .select({ issueKey: timeEntries.issueKey })
    .from(timeEntries)
    .where(
      and(
        isNotNull(timeEntries.issueKey),
        // Not LIKE: `_` is a wildcard there and project keys may contain it.
        prefix ? sql`substr(${timeEntries.issueKey}, 1, ${prefix.length}) = ${prefix}` : undefined,
      ),
    )
    .groupBy(timeEntries.issueKey)
    .orderBy(desc(max(timeEntries.startedAt)))
    .limit(limit)
  return rows.flatMap((row) => (row.issueKey ? [row.issueKey] : []))
}
