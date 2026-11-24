import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

// Local MCP server for agents, see src-tauri/src/mcp.rs. Rust only carries the messages; the tools
// run here, in `src/app/mcp`.

export type McpConnection = {
  /** `http://127.0.0.1:<port>/mcp` */
  url: string
  /** Bearer token the client must send; kept in the Keychain. */
  token: string
  isRunning: boolean
}

export const getMcpConnection = () => invoke<McpConnection>('mcp_connection')

/** Starts the server unless it runs already. Rejects when its port is taken. */
export const startMcpServer = () => invoke<McpConnection>('mcp_start')

export const stopMcpServer = () => invoke<void>('mcp_stop')

export type McpRequest = { method: 'tools/list' | 'tools/call'; params: unknown }

/** A JSON-RPC error for the client, e.g. an unknown tool. */
export class McpRpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message)
  }
}

export const MCP_INVALID_PARAMS = -32602
const MCP_INTERNAL_ERROR = -32603

/**
 * Answers the requests Rust forwards with `handler`'s result; a thrown `McpRpcError` becomes that
 * JSON-RPC error. Resolves to the unlisten function.
 */
export const onMcpRequest = (handler: (request: McpRequest) => Promise<unknown>) =>
  listen<McpRequest & { id: number }>('mcp://request', async ({ payload: { id, ...request } }) => {
    try {
      await invoke('mcp_respond', { id, result: await handler(request) })
    } catch (error) {
      const code = error instanceof McpRpcError ? error.code : MCP_INTERNAL_ERROR
      const message = error instanceof Error ? error.message : String(error)
      await invoke('mcp_respond', { id, error: { code, message } }).catch(() => undefined)
    }
  })
