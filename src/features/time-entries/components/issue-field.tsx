import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompleteStatus,
} from '@/components/ui/autocomplete'
import { InputGroup, InputGroupAddon, InputGroupText } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { useDebouncedValue } from '@/hooks/use-debounced-value'

import { useSearchIssues } from '../hooks/use-search-issues'
import type { IssueOption, ProjectOption } from '../types'
import { issueSearchParams } from '../utils/issue-input'

const SEARCH_DELAY_MS = 250

type IssueFieldProps = {
  id: string
  /** What's typed: empty, an issue number (of `projectKey`), a full key, or search text. */
  value: string
  projectKey: string | null
  projects: ProjectOption[]
  disabled?: boolean
  invalid?: boolean
  onValueChange: (value: string) => void
  onPick: (issue: IssueOption) => void
  onBlur: () => void
}

/**
 * The issue of an entry: type its number (with a project picked), its key, or words from its title,
 * and pick from what Jira finds. Picking is optional: whatever is typed is kept.
 */
export function IssueField({
  id,
  value,
  projectKey,
  projects,
  disabled = false,
  invalid = false,
  onValueChange,
  onPick,
  onBlur,
}: IssueFieldProps) {
  const searchIssues = useSearchIssues()
  const [open, setOpen] = useState(false)
  // The title of the issue just picked, shown under the field until something else is typed.
  const [pickedSummary, setPickedSummary] = useState<string | null>(null)
  const anchor = useRef<HTMLDivElement | null>(null)

  const params = issueSearchParams(useDebouncedValue(value, SEARCH_DELAY_MS), projectKey)
  const search = useQuery({
    queryKey: ['issue-search', params.query, params.projectKey],
    queryFn: () => searchIssues!(params),
    enabled: open && searchIssues !== null,
    placeholderData: keepPreviousData,
  })
  const issues = search.data ?? []

  // The key goes before the number like before (`PROJ-` `123`), but not before search text.
  const showProjectPrefix = projectKey !== null && /^\d*$/.test(value.trim())
  const projectOf = (key: string) =>
    projects.find((project) => key.startsWith(`${project.key}-`)) ?? null

  return (
    <>
      <Autocomplete
        items={issues}
        mode="none"
        value={value}
        open={open && searchIssues !== null}
        onOpenChange={setOpen}
        openOnInputClick
        itemToStringValue={(issue: IssueOption) => issue.key}
        onValueChange={(next, details) => {
          const picked =
            details.reason === 'item-press' ? issues.find((issue) => issue.key === next) : undefined
          setPickedSummary(picked?.summary ?? null)
          if (picked) onPick(picked)
          else onValueChange(next)
        }}
        disabled={disabled}
      >
        <InputGroup ref={anchor}>
          {showProjectPrefix && (
            <InputGroupAddon align="inline-start">
              <InputGroupText className="text-foreground">{projectKey}-</InputGroupText>
            </InputGroupAddon>
          )}
          <AutocompleteInput
            id={id}
            // Reads as one key: `PROJ-` then the number.
            className={showProjectPrefix ? 'pl-0!' : undefined}
            placeholder={
              projectKey ? 'Number, or search by key or title' : 'Search by key or title'
            }
            disabled={disabled}
            aria-invalid={invalid}
            onBlur={onBlur}
          />
        </InputGroup>
        <AutocompleteContent anchor={anchor}>
          <AutocompleteStatus>
            {search.isFetching && issues.length === 0 && (
              <>
                <Spinner />
                Searching Jira…
              </>
            )}
          </AutocompleteStatus>
          <AutocompleteEmpty>
            {search.isFetching
              ? null
              : search.isError
                ? 'Could not search Jira. What you type is kept.'
                : params.query
                  ? 'No matching issue. What you type is kept.'
                  : 'No recent or assigned issues'}
          </AutocompleteEmpty>
          <AutocompleteList>
            {(issue: IssueOption) => {
              const avatar = projectOf(issue.key)?.avatar
              return (
                <AutocompleteItem key={issue.key} value={issue}>
                  {avatar ? (
                    <img src={avatar} alt="" className="size-4 shrink-0 rounded-sm" />
                  ) : (
                    <span className="size-4 shrink-0" />
                  )}
                  <span className="shrink-0 font-medium">{issue.key}</span>
                  <span className="truncate text-muted-foreground">{issue.summary}</span>
                </AutocompleteItem>
              )
            }}
          </AutocompleteList>
        </AutocompleteContent>
      </Autocomplete>
      {pickedSummary && (
        <p className="truncate text-xs text-muted-foreground" title={pickedSummary}>
          {pickedSummary}
        </p>
      )}
    </>
  )
}
