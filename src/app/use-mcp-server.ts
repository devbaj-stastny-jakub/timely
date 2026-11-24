import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { toast } from 'sonner'

import { mcpConnectionKeys } from '@/features/settings/api/get-mcp-connection'
import { useSettings } from '@/features/settings/api/get-settings'
import { timeEntriesKeys } from '@/features/time-entries/api/query-keys'
import { onMcpRequest, startMcpServer, stopMcpServer } from '@/lib/mcp'

import { handleMcpRequest } from './mcp/handle-request'

/**
 * Runs the local MCP server (src-tauri/src/mcp.rs) while it is enabled in Settings and answers its
 * tool calls. Entries an agent changes are refetched, so the window, menu bar timer included,
 * follows along.
 */
export function useMcpServer() {
  const queryClient = useQueryClient()
  const settings = useSettings().data
  const isLoaded = settings !== undefined
  const isEnabled = settings?.mcpEnabled ?? false

  useEffect(() => {
    if (!isLoaded) return
    const refreshConnection = () =>
      queryClient.invalidateQueries({ queryKey: mcpConnectionKeys.all })
    if (!isEnabled) {
      void stopMcpServer().finally(refreshConnection)
      return
    }
    const unlisten = onMcpRequest((request) =>
      handleMcpRequest(request, {
        onEntriesChanged: () =>
          void queryClient.invalidateQueries({ queryKey: timeEntriesKeys.all }),
      }),
    )
    startMcpServer()
      .catch((error: unknown) =>
        toast.error(
          `Could not start the MCP server: ${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      .finally(refreshConnection)
    return () => void unlisten.then((stop) => stop())
  }, [queryClient, isLoaded, isEnabled])
}
