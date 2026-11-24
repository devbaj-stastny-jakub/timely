import { createFileRoute } from '@tanstack/react-router'

import { ContentLayout } from '@/components/layouts/content-layout'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { AUTO_PUSH_HOUR } from '@/config/constants'
import { getJiraProjectsSummaryQueryOptions } from '@/features/jira/api/get-projects'
import { JiraProjectsSyncRow } from '@/features/jira/components/jira-projects-sync-row'
import { useSettings } from '@/features/settings/api/get-settings'
import { AppearancePicker } from '@/features/settings/components/appearance-picker'
import { McpServerSettings } from '@/features/settings/components/mcp-server-settings'
import { TimerShortcutPicker } from '@/features/settings/components/timer-shortcut-picker'
import { getTimetrackerTagsSummaryQueryOptions } from '@/features/timetracker/api/get-tags'
import { TimetrackerTagsSyncRow } from '@/features/timetracker/components/timetracker-tags-sync-row'

import { getAutoPushStateQueryOptions } from '../push-worklogs'

import { NightlyPushSyncRow } from './-components/nightly-push-sync-row'

export const Route = createFileRoute('/settings')({
  loader: ({ context: { queryClient } }) =>
    Promise.all([
      queryClient.ensureQueryData(getJiraProjectsSummaryQueryOptions()),
      queryClient.ensureQueryData(getTimetrackerTagsSummaryQueryOptions()),
      queryClient.ensureQueryData(getAutoPushStateQueryOptions()),
    ]),
  component: SettingsPage,
})

function SettingsPage() {
  const settings = useSettings().data

  return (
    <ContentLayout>
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>System follows the macOS Light / Dark setting.</CardDescription>
        </CardHeader>
        <CardContent>
          <AppearancePicker />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Timer shortcut</CardTitle>
          <CardDescription>
            Starts or stops the timer from any app, even one in full screen. A small badge at the
            top of the screen confirms it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TimerShortcutPicker />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Synced data</CardTitle>
          <CardDescription>
            Cached locally for pickers. Synced automatically once a day while the app is open.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <JiraProjectsSyncRow isConfigured={settings?.isJiraConfigured ?? false} />
          <Separator />
          <TimetrackerTagsSyncRow isConfigured={settings?.hasTimetrackerApiToken ?? false} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Worklogs</CardTitle>
          <CardDescription>
            Every day at {AUTO_PUSH_HOUR}:00, while the app is open, finished entries with an issue
            are pushed to Timetracker. A missed night is caught up when the app next runs, as far as
            yesterday: older days can no longer be logged. Push today or yesterday by hand with the
            Push button at the bottom of its calendar column.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NightlyPushSyncRow isConfigured={settings?.hasTimetrackerApiToken ?? false} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>MCP server</CardTitle>
          <CardDescription>
            Lets AI agents such as Claude Code read your time entries and create, edit or delete
            them, through the same rules as the app.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <McpServerSettings />
        </CardContent>
      </Card>
    </ContentLayout>
  )
}
