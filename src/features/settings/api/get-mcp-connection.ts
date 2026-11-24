import { queryOptions, useQuery } from '@tanstack/react-query'

import { getMcpConnection } from '@/lib/mcp'

import { settingsKeys } from './get-settings'

export const mcpConnectionKeys = {
  all: [...settingsKeys.all, 'mcp-connection'] as const,
}

export const getMcpConnectionQueryOptions = () =>
  queryOptions({
    queryKey: mcpConnectionKeys.all,
    queryFn: getMcpConnection,
  })

export const useMcpConnection = () => useQuery(getMcpConnectionQueryOptions())
