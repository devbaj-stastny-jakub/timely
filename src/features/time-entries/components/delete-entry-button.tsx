import { Trash2Icon } from 'lucide-react'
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
import { Spinner } from '@/components/ui/spinner'

import { useDeleteTimeEntry } from '../api/delete-time-entry'
import type { TimeEntry } from '../types'

/** Deletes the pushed worklog of an entry, supplied by the app layer (Timetracker). */
export type DeleteWorklog = (jiraWorklogId: string) => Promise<unknown>

/**
 * Trash button that asks before deleting. A pushed entry's worklog is deleted first, so a failure
 * there keeps the entry and nothing is left orphaned.
 */
export function DeleteEntryButton({
  entry,
  deleteWorklog,
  onDeleted,
}: {
  entry: TimeEntry
  deleteWorklog?: DeleteWorklog
  onDeleted?: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [isPending, setIsPending] = useState(false)
  const deleteEntry = useDeleteTimeEntry()
  const title = entry.description || entry.issueKey
  const deletesWorklog = entry.jiraWorklogId !== null && deleteWorklog !== undefined

  const confirm = async () => {
    setIsPending(true)
    try {
      if (entry.jiraWorklogId && deleteWorklog) {
        try {
          await deleteWorklog(entry.jiraWorklogId)
        } catch (error) {
          toast.error(
            `Could not delete the worklog, so the entry is kept: ${(error as Error).message}`,
          )
          return
        }
      }
      try {
        await deleteEntry.mutateAsync({ id: entry.id })
      } catch (error) {
        // A retry is safe: the worklog, if any, is gone and a missing one counts as deleted.
        toast.error(`Could not delete the entry: ${(error as Error).message}`)
        return
      }
      toast.success(deletesWorklog ? 'Entry and worklog deleted' : 'Entry deleted')
      setIsOpen(false)
      onDeleted?.()
    } finally {
      setIsPending(false)
    }
  }

  return (
    <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
      <AlertDialogTrigger
        render={<Button type="button" variant="ghost" size="icon-sm" aria-label="Delete entry" />}
      >
        <Trash2Icon />
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title ? `Delete “${title}”?` : 'Delete this entry?'}</AlertDialogTitle>
          <AlertDialogDescription>
            {deletesWorklog
              ? 'Its worklog is deleted in Timetracker and Jira too. This cannot be undone.'
              : entry.jiraWorklogId
                ? 'It is removed from Timely only. The worklog in Timetracker and Jira stays.'
                : 'This cannot be undone.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={() => void confirm()}
          >
            {isPending && <Spinner />}
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
