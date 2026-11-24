import { CheckIcon, CopyIcon, PlugIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import type { McpConnection } from '@/lib/mcp'

import { useMcpConnection } from '../api/get-mcp-connection'
import { useSettings } from '../api/get-settings'
import { useUpdateMcpEnabled } from '../api/update-mcp-enabled'

/** On / off switch for the local MCP server, with how to connect an agent to it. */
export function McpServerSettings() {
  const isEnabled = useSettings().data?.mcpEnabled ?? false
  const connection = useMcpConnection().data
  const updateEnabled = useUpdateMcpEnabled({
    onError: (error) => toast.error(`Could not save the setting: ${error.message}`),
  })

  const status = !isEnabled
    ? 'Off'
    : connection?.isRunning
      ? `Running at ${connection.url}`
      : 'Starting…'

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Switch
          id="mcp-enabled"
          checked={isEnabled}
          onCheckedChange={(checked) => updateEnabled.mutate(checked)}
        />
        <div className="flex flex-col gap-0.5">
          <Label htmlFor="mcp-enabled">Enable MCP server</Label>
          <span className="text-xs text-muted-foreground">{status}</span>
        </div>
      </div>
      {connection && <ConnectDialog connection={connection} />}
    </div>
  )
}

function ConnectDialog({ connection }: { connection: McpConnection }) {
  const claudeCode = `claude mcp add --transport http --scope user timely ${connection.url} --header "Authorization: Bearer ${connection.token}"`
  const json = JSON.stringify(
    {
      mcpServers: {
        timely: {
          type: 'http',
          url: connection.url,
          headers: { Authorization: `Bearer ${connection.token}` },
        },
      },
    },
    null,
    2,
  )

  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <PlugIcon />
        How to connect
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Connect an agent</DialogTitle>
          <DialogDescription>
            The server listens on this Mac only, while Timely runs (the menu bar is enough). Agents
            get the same actions as the app: list, create, edit and delete entries, run the timer,
            push worklogs and query the data read-only.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <Step title="Claude Code">
            Run in a terminal, then check it with <code>/mcp</code> in Claude Code:
            <Snippet value={claudeCode} />
          </Step>
          <Step title="Other clients">
            Any MCP client with Streamable HTTP support, e.g. a project&apos;s{' '}
            <code>.mcp.json</code>:
            <Snippet value={json} />
          </Step>
          <Step title="Try it">
            Ask e.g. “What did I work on last week?” or “Log 2 hours on PROJ-12 yesterday from
            9:00”.
          </Step>
          <p className="text-xs text-muted-foreground">
            The token lets anything on this Mac change your entries: keep it private. It is stored
            in the Keychain. Turning the server off stops it; the token stays the same.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5">
      <h3 className="font-medium">{title}</h3>
      <div className="flex min-w-0 flex-col gap-2 text-muted-foreground">{children}</div>
    </section>
  )
}

function Snippet({ value }: { value: string }) {
  const [isCopied, setIsCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), 1500)
    } catch (error) {
      toast.error(`Could not copy: ${(error as Error).message}`)
    }
  }

  return (
    <div className="relative min-w-0 rounded-lg border border-border bg-muted/50">
      <pre className="overflow-x-auto p-3 pr-11 font-mono text-xs break-all whitespace-pre-wrap text-foreground">
        {value}
      </pre>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Copy"
        className="absolute top-1.5 right-1.5"
        onClick={() => void copy()}
      >
        {isCopied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  )
}
