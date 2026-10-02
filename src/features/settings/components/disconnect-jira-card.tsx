import { useState } from 'react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'

import { useDisconnectJira } from '../api/disconnect-jira'
import { useSettings } from '../api/get-settings'

export function DisconnectJiraCard({ onDisconnected }: { onDisconnected?: () => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const settings = useSettings().data
  const hasAnythingStored = Boolean(
    settings?.jiraSiteUrl ||
    settings?.jiraEmail ||
    settings?.hasJiraApiToken ||
    settings?.hasTimetrackerApiToken,
  )

  const disconnect = useDisconnectJira({
    onSuccess: () => {
      setIsOpen(false)
      toast.success('Jira disconnected')
      onDisconnected?.()
    },
    onError: (error) => toast.error(`Could not disconnect: ${error.message}`),
  })

  return (
    <Card className="ring-destructive/30">
      <CardHeader>
        <CardTitle>Disconnect Jira</CardTitle>
        <CardDescription>
          Deletes the Jira and Timetracker API tokens from the macOS Keychain, clears the Jira site
          and email, and drops the synced projects and tags. Time entries and worklogs already
          pushed to Jira are kept.
        </CardDescription>
        <CardAction>
          <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
            <AlertDialogTrigger
              render={<Button variant="destructive" disabled={!hasAnythingStored} />}
            >
              Disconnect
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Disconnect Jira?</AlertDialogTitle>
                <AlertDialogDescription>
                  Both API tokens are deleted from the Keychain. To reconnect, you will need to
                  paste them again.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={disconnect.isPending}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={disconnect.isPending}
                  onClick={() => disconnect.mutate()}
                >
                  {disconnect.isPending && <Spinner />}
                  Disconnect
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardAction>
      </CardHeader>
    </Card>
  )
}
