import { useMutation, useQueryClient } from '@tanstack/react-query'

import { db, jiraProjects } from '@/lib/db'
import { jiraImageDataUrl, jiraRequest } from '@/lib/jira-client'
import type { MutationConfig } from '@/lib/query-client'
import { trackSync } from '@/lib/sync-state'

import type { JiraProjectResponse, JiraProjectsPage } from '../types'

import { jiraProjectsKeys } from './get-projects'

const PAGE_SIZE = 100
// Keeps each INSERT well under SQLite's bound-parameter limit.
const INSERT_CHUNK = 200
// Parallel avatar downloads, gentle on Jira's rate limits.
const AVATAR_CONCURRENCY = 6

/** Every project the user can browse, following pagination. */
export async function fetchJiraProjects() {
  const projects: JiraProjectResponse[] = []
  for (let startAt = 0; ; startAt += PAGE_SIZE) {
    const page = await jiraRequest<JiraProjectsPage>('/rest/api/3/project/search', {
      query: { startAt, maxResults: PAGE_SIZE, orderBy: 'key' },
    })
    projects.push(...page.values)
    if (page.isLast || page.values.length === 0) return projects
  }
}

/**
 * Project avatars as `data:` URLs, keyed by avatar URL. Jira serves them only with credentials, so
 * an `<img>` can't load the URL itself. A failed download just leaves that project without one.
 */
export async function fetchJiraAvatars(urls: string[]) {
  const avatars = new Map<string, string>()
  const queue = [...new Set(urls)]
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      try {
        avatars.set(url, await jiraImageDataUrl(url))
      } catch {
        // Keep going; the picker falls back to no icon.
      }
    }
  }
  await Promise.all(Array.from({ length: AVATAR_CONCURRENCY }, worker))
  return avatars
}

const avatarUrlOf = (project: JiraProjectResponse) => project.avatarUrls?.['48x48'] ?? null

/** Replaces the cached projects in one transaction, so a failed write keeps the old list. */
export async function replaceJiraProjects(
  projects: JiraProjectResponse[],
  avatars: Map<string, string> = new Map(),
) {
  const rows = projects.map((project) => {
    const avatarUrl = avatarUrlOf(project)
    return {
      id: project.id,
      key: project.key,
      name: project.name,
      projectTypeKey: project.projectTypeKey ?? null,
      avatarUrl,
      avatar: (avatarUrl && avatars.get(avatarUrl)) ?? null,
    }
  })
  const inserts = []
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    inserts.push(db.insert(jiraProjects).values(rows.slice(i, i + INSERT_CHUNK)))
  }
  await db.batch([db.delete(jiraProjects), ...inserts])
}

/** Downloads the projects from Jira into the local cache. Resolves to how many there are. */
export const syncJiraProjects = () =>
  trackSync('jira-projects', async () => {
    const projects = await fetchJiraProjects()
    const avatarUrls = projects.map(avatarUrlOf).filter((url) => url !== null)
    await replaceJiraProjects(projects, await fetchJiraAvatars(avatarUrls))
    return projects.length
  })

/** Shared by the Sync button and the daily sync, so both show as one "syncing" state. */
export const syncJiraProjectsMutationKey = [...jiraProjectsKeys.all, 'sync'] as const

export const useSyncJiraProjects = (config?: MutationConfig<typeof syncJiraProjects>) => {
  const queryClient = useQueryClient()
  return useMutation({
    ...config,
    mutationKey: syncJiraProjectsMutationKey,
    mutationFn: syncJiraProjects,
    onSettled: (...args) => {
      // Failures are recorded in the sync state too.
      void queryClient.invalidateQueries({ queryKey: jiraProjectsKeys.all })
      config?.onSettled?.(...args)
    },
  })
}
