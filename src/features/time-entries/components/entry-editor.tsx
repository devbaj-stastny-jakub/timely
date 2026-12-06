import { useForm } from '@tanstack/react-form'
import type { ReactNode } from 'react'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroupAddon } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { formatTime } from '@/utils/date'
import { durationSeconds, formatDuration } from '@/utils/duration'

import type { ProjectOption, TagOption, TimeEntryDetails } from '../types'
import { issueInputError, issueKeyPattern, resolveIssueInput } from '../utils/issue-input'

import { IssueField } from './issue-field'

const detailsSchema = z
  .object({
    description: z.string().trim(),
    projectKey: z.string().nullable(),
    /** The issue field's text: a number of `projectKey`'s issue, a full key, or empty. */
    issue: z.string(),
    tagIds: z.array(z.number()),
  })
  .superRefine(({ issue, projectKey }, ctx) => {
    const message = issueInputError(issue, projectKey)
    if (message) ctx.addIssue({ code: 'custom', path: ['issue'], message })
  })

type EntryEditorProps = {
  range: { startedAt: Date; endedAt: Date | null }
  details: TimeEntryDetails
  projects: ProjectOption[]
  tags: TagOption[]
  /** Pushed entries are worklogs now and can only be looked at. */
  readOnly?: boolean
  isPending?: boolean
  onSubmit: (details: TimeEntryDetails) => Promise<unknown>
  onCancel: () => void
  /** Actions next to the form buttons, e.g. delete and push. */
  actions?: ReactNode
}

/** Title, project, issue and tags of an entry. Everything is optional. */
export function EntryEditor({
  range,
  details,
  projects,
  tags,
  readOnly = false,
  isPending = false,
  onSubmit,
  onCancel,
  actions,
}: EntryEditorProps) {
  // An issue's own prefix wins over a (possibly different) stored project.
  const [, issueProjectKey, issueNumber] = issueKeyPattern.exec(details.issueKey ?? '') ?? []
  const form = useForm({
    defaultValues: {
      description: details.description,
      projectKey: issueProjectKey ?? details.projectKey,
      // Shown as the number after the project's key, like it's typed.
      issue: issueNumber ?? details.issueKey ?? '',
      tagIds: details.tagIds,
    },
    validators: { onSubmit: detailsSchema },
    onSubmit: async ({ value }) => {
      const { issue, ...parsed } = detailsSchema.parse(value)
      try {
        await onSubmit({ ...parsed, ...resolveIssueInput(issue, parsed.projectKey) })
      } catch {
        // Toasted by the mutation; keep the values so the user can retry.
      }
    },
  })

  const tagsAnchor = useComboboxAnchor()
  const dateLabel = range.startedAt.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onKeyDown={(event) => {
        // Enter in a picker selects the highlighted option; it must not submit the form too.
        if (event.key === 'Enter' && (event.target as HTMLElement).role === 'combobox') {
          event.preventDefault()
        }
      }}
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
        <span>
          {dateLabel} · {formatTime(range.startedAt)}–
          {range.endedAt ? formatTime(range.endedAt) : 'now'}
        </span>
        {range.endedAt && (
          <span className="font-medium text-foreground">
            {formatDuration(durationSeconds(range.startedAt, range.endedAt))}
          </span>
        )}
      </div>

      <form.Field name="description">
        {(field) => (
          <Input
            aria-label="Title"
            placeholder="What did you work on?"
            autoFocus
            disabled={readOnly}
            value={field.state.value}
            onBlur={field.handleBlur}
            onChange={(event) => field.handleChange(event.target.value)}
          />
        )}
      </form.Field>

      <form.Field name="projectKey">
        {(field) => {
          const selected = projects.find((project) => project.key === field.state.value) ?? null
          return (
            <Field>
              <FieldLabel>Project</FieldLabel>
              <Combobox
                items={projects}
                autoHighlight
                value={selected}
                onValueChange={(project) => field.handleChange(project?.key ?? null)}
                itemToStringLabel={(project) => `${project.key} · ${project.name}`}
                isItemEqualToValue={(a, b) => a.key === b.key}
                disabled={readOnly}
              >
                <ComboboxInput placeholder="No project" showClear={!!field.state.value}>
                  {selected?.avatar && (
                    <InputGroupAddon align="inline-start">
                      <ProjectAvatar src={selected.avatar} />
                    </InputGroupAddon>
                  )}
                </ComboboxInput>
                <ComboboxContent>
                  <ComboboxEmpty>
                    {projects.length ? 'No matching project' : 'Sync Jira projects in Settings'}
                  </ComboboxEmpty>
                  <ComboboxList>
                    {(project: ProjectOption) => (
                      <ComboboxItem key={project.key} value={project}>
                        {project.avatar ? (
                          <ProjectAvatar src={project.avatar} />
                        ) : (
                          <span className="size-4 shrink-0" />
                        )}
                        <span className="font-medium">{project.key}</span>
                        <span className="truncate text-muted-foreground">{project.name}</span>
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            </Field>
          )
        }}
      </form.Field>

      <form.Subscribe selector={(state) => state.values.projectKey}>
        {(projectKey) => (
          <form.Field name="issue">
            {(field) => {
              const isInvalid = !field.state.meta.isValid
              // A key of a synced project shows as that project plus the number.
              const setIssue = (key: string) => {
                const [, keyProject, keyNumber] =
                  issueKeyPattern.exec(key.trim().toUpperCase()) ?? []
                if (keyProject && projects.some((project) => project.key === keyProject)) {
                  form.setFieldValue('projectKey', keyProject)
                  field.handleChange(keyNumber!)
                } else {
                  field.handleChange(key)
                }
              }
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor="entry-issue">Issue</FieldLabel>
                  <IssueField
                    id="entry-issue"
                    value={field.state.value}
                    projectKey={projectKey}
                    projects={projects}
                    disabled={readOnly}
                    invalid={isInvalid}
                    onBlur={field.handleBlur}
                    // Typing or pasting a full key (`PROJ-123`) switches the project too.
                    onValueChange={setIssue}
                    onPick={(issue) => {
                      setIssue(issue.key)
                      // The title is a local note; start it from the issue's when it's empty.
                      if (issue.summary && !form.getFieldValue('description').trim()) {
                        form.setFieldValue('description', issue.summary)
                      }
                    }}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              )
            }}
          </form.Field>
        )}
      </form.Subscribe>

      <form.Field name="tagIds">
        {(field) => (
          <Field>
            <FieldLabel>Tags</FieldLabel>
            <Combobox
              multiple
              items={tags}
              autoHighlight
              value={tags.filter((tag) => field.state.value.includes(tag.id))}
              onValueChange={(selected) => field.handleChange(selected.map((tag) => tag.id))}
              itemToStringLabel={(tag) => tag.name}
              isItemEqualToValue={(a, b) => a.id === b.id}
              disabled={readOnly}
            >
              <ComboboxChips ref={tagsAnchor}>
                <ComboboxValue>
                  {(selected: TagOption[]) => (
                    <>
                      {selected.map((tag) => (
                        <ComboboxChip key={tag.id}>{tag.name}</ComboboxChip>
                      ))}
                      <ComboboxChipsInput placeholder={selected.length ? '' : 'No tags'} />
                    </>
                  )}
                </ComboboxValue>
              </ComboboxChips>
              <ComboboxContent anchor={tagsAnchor}>
                <ComboboxEmpty>
                  {tags.length ? 'No matching tag' : 'Sync Timetracker tags in Settings'}
                </ComboboxEmpty>
                <ComboboxList>
                  {(tag: TagOption) => (
                    <ComboboxItem key={tag.id} value={tag}>
                      {tag.name}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </Field>
        )}
      </form.Field>

      <div className="flex items-center gap-2">
        {actions}
        <div className="flex-1" />
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {readOnly ? 'Close' : 'Cancel'}
        </Button>
        {!readOnly && (
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button type="submit" size="sm" disabled={isSubmitting || isPending}>
                {(isSubmitting || isPending) && <Spinner />}
                Save
              </Button>
            )}
          </form.Subscribe>
        )}
      </div>
    </form>
  )
}

const ProjectAvatar = ({ src }: { src: string }) => (
  <img src={src} alt="" className="size-4 shrink-0 rounded-sm" />
)
