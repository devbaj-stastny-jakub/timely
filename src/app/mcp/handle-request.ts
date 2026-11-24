import { z } from 'zod'

import { MCP_INVALID_PARAMS, McpRpcError, type McpRequest } from '@/lib/mcp'

import { tools, type Tool } from './tools'

const toolDefinition = ({ name, title, description, input, annotations }: Tool) => {
  const inputSchema: Record<string, unknown> = z.toJSONSchema(input, { io: 'input' })
  delete inputSchema.$schema
  return { name, title, description, inputSchema, annotations }
}

const textResult = (value: unknown, isError = false) => ({
  content: [
    { type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) },
  ],
  isError,
})

const callParamsSchema = z.object({
  name: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
})

type Options = { onEntriesChanged: () => void }

export const listTools = () => ({ tools: tools.map(toolDefinition) })

/**
 * Runs a tool. A refused or failed call is a result with `isError`, so the agent sees why; only a
 * malformed request is a JSON-RPC error.
 */
export async function callTool(rawParams: unknown, { onEntriesChanged }: Options) {
  const params = callParamsSchema.safeParse(rawParams)
  if (!params.success) throw new McpRpcError(MCP_INVALID_PARAMS, z.prettifyError(params.error))
  const tool = tools.find((tool) => tool.name === params.data.name)
  if (!tool) throw new McpRpcError(MCP_INVALID_PARAMS, `Unknown tool ${params.data.name}`)

  const input = tool.input.safeParse(params.data.arguments ?? {})
  if (!input.success) return textResult(z.prettifyError(input.error), true)
  try {
    return textResult(await tool.run(input.data as never))
  } catch (error) {
    return textResult(error instanceof Error ? error.message : String(error), true)
  } finally {
    // Also after a failure: a push can fail halfway.
    if (tool.changesEntries) onEntriesChanged()
  }
}

/** Answers the `tools/list` and `tools/call` requests Rust forwards. */
export const handleMcpRequest = async (request: McpRequest, options: Options) =>
  request.method === 'tools/list' ? listTools() : callTool(request.params, options)
