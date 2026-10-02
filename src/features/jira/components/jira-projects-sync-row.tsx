import { useIsMutating } from '@tanstack/react-query'
import { FolderKanbanIcon } from 'lucide-react'
import { toast } from 'sonner'

import { SyncStatusRow } from '@/components/sync-status-row'

import { useJiraProjectsSummary } from '../api/get-projects'
import { syncJiraProjectsMutationKey, useSyncJiraProjects } from '../api/sync-projects'

const plural = (count: number) => `${count} ${count === 1 ? 'project' : 'projects'}`

export function JiraProjectsSyncRow({ isConfigured }: { isConfigured: boolean }) {
  const summary = useJiraProjectsSummary().data
  const syncProjects = useSyncJiraProjects({
    onSuccess: (count) => toast.success(`Synced ${plural(count)} from Jira`),
    onError: (error) => toast.error(`Jira projects sync failed: ${error.message}`),
  })
  // Also true while the daily sync runs.
  const isSyncing = useIsMutating({ mutationKey: syncJiraProjectsMutationKey }) > 0

  return (
    <SyncStatusRow
      icon={FolderKanbanIcon}
      title="Jira projects"
      countLabel={summary && plural(summary.count)}
      sync={summary?.sync}
      isSyncing={isSyncing}
      onSync={() => syncProjects.mutate()}
      unavailableReason={isConfigured ? undefined : 'Connect Jira in your profile to sync.'}
    />
  )
}
