import type { TimeEntry } from '../types'

import { projectKeyOf } from './project-key'

/** How many `--series-*` colors projects cycle through. */
export const PROJECT_COLOR_COUNT = 6

/** A project key with the start of one of its entries. */
export type ProjectUse = Pick<TimeEntry, 'projectKey' | 'issueKey' | 'startedAt'>

/**
 * Color slot (0-based) per project, in the order the projects were first tracked. A new project
 * takes the next slot and never shifts older ones, so colors stay put across weeks and months;
 * only past `PROJECT_COLOR_COUNT` projects do they repeat.
 */
export function projectColorSlots(uses: ProjectUse[]): Record<string, number> {
  const firstUse = new Map<string, number>()
  for (const use of uses) {
    const key = projectKeyOf(use)
    const time = use.startedAt.getTime()
    if (key && time < (firstUse.get(key) ?? Infinity)) firstUse.set(key, time)
  }
  return Object.fromEntries(
    [...firstUse]
      .sort(([keyA, a], [keyB, b]) => a - b || keyA.localeCompare(keyB))
      .map(([key], index) => [key, index % PROJECT_COLOR_COUNT]),
  )
}
