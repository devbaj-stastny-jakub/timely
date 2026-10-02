import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'

import { ContentLayout } from '@/components/layouts/content-layout'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { JiraAccountCard } from '@/features/jira/components/jira-account-card'
import { getSettingsQueryOptions, useSettings } from '@/features/settings/api/get-settings'
import { DisconnectJiraCard } from '@/features/settings/components/disconnect-jira-card'
import { SettingsForm } from '@/features/settings/components/settings-form'

export const Route = createFileRoute('/profile')({
  loader: ({ context: { queryClient } }) => queryClient.ensureQueryData(getSettingsQueryOptions()),
  component: ProfilePage,
})

function ProfilePage() {
  const settings = useSettings().data
  // Remounting drops edited field values, which the form keeps over new stored settings.
  const [formKey, setFormKey] = useState(0)

  return (
    <ContentLayout>
      <h1 className="text-xl font-semibold tracking-tight">Profile</h1>
      <JiraAccountCard isConfigured={settings?.isJiraConfigured ?? false} />
      <Card>
        <CardHeader>
          <CardTitle>Connections</CardTitle>
          <CardDescription>
            Entries are pushed to Everit Timetracker with their tags, which logs them as Jira
            worklogs. Jira itself provides your account and the project list.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm key={formKey} />
        </CardContent>
      </Card>
      <DisconnectJiraCard onDisconnected={() => setFormKey((key) => key + 1)} />
    </ContentLayout>
  )
}
