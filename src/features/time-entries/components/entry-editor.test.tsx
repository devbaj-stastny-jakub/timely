import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SearchIssuesContext } from '../hooks/use-search-issues'
import type { SearchIssues, TimeEntryDetails } from '../types'

import { EntryEditor } from './entry-editor'

const projects = [
  { key: 'WEB', name: 'Website', avatar: null },
  { key: 'API', name: 'Backend', avatar: null },
]

const emptyDetails: TimeEntryDetails = {
  description: '',
  projectKey: null,
  issueKey: null,
  tagIds: [],
}

function renderEditor(details: TimeEntryDetails, searchIssues: SearchIssues) {
  const onSubmit = vi.fn(async () => {})
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SearchIssuesContext value={searchIssues}>
        <EntryEditor
          range={{ startedAt: new Date(2026, 11, 1, 9), endedAt: new Date(2026, 11, 1, 10) }}
          details={details}
          projects={projects}
          tags={[]}
          onSubmit={onSubmit}
          onCancel={() => {}}
        />
      </SearchIssuesContext>
    </QueryClientProvider>,
  )
  return { onSubmit, issueInput: screen.getByLabelText('Issue') as HTMLInputElement }
}

/** Like typing: the popup only opens for input with an `inputType` (not autofill). */
const type = (input: HTMLInputElement, value: string) =>
  fireEvent.input(input, { target: { value }, inputType: 'insertText' })

// `hidden`: an open suggestion popup hides the rest of the form from the accessibility tree.
const save = () =>
  act(() => fireEvent.click(screen.getByRole('button', { name: 'Save', hidden: true })))

describe('entry editor issue search', () => {
  afterEach(cleanup)

  it('suggests issues on click and fills project, number and title from a pick', async () => {
    const searchIssues = vi.fn<SearchIssues>(async ({ query }) =>
      query === 'login'
        ? [{ key: 'API-7', summary: 'Fix login' }]
        : [{ key: 'WEB-1', summary: 'Recent one' }],
    )
    const { onSubmit, issueInput } = renderEditor(emptyDetails, searchIssues)

    fireEvent.mouseDown(issueInput)
    expect(await screen.findByText('Recent one')).toBeInTheDocument()
    expect(searchIssues).toHaveBeenCalledWith({ query: '', projectKey: null })

    type(issueInput, 'login')
    const option = await screen.findByText('Fix login')
    expect(searchIssues).toHaveBeenCalledWith({ query: 'login', projectKey: null })

    fireEvent.click(option)
    await waitFor(() => expect(issueInput.value).toBe('7'))
    expect(screen.getByText('API-')).toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('Fix login')

    await save()
    expect(onSubmit).toHaveBeenCalledWith({
      description: 'Fix login',
      projectKey: 'API',
      issueKey: 'API-7',
      tagIds: [],
    })
  })

  it('looks a typed number up in the selected project and keeps it without a pick', async () => {
    const searchIssues = vi.fn<SearchIssues>(async () => [])
    const { onSubmit, issueInput } = renderEditor(
      { ...emptyDetails, description: 'Mine', projectKey: 'WEB' },
      searchIssues,
    )

    fireEvent.mouseDown(issueInput)
    type(issueInput, '42')
    await waitFor(() =>
      expect(searchIssues).toHaveBeenCalledWith({ query: 'WEB-42', projectKey: 'WEB' }),
    )
    expect(await screen.findByText(/No matching issue/)).toBeInTheDocument()

    await save()
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Mine', projectKey: 'WEB', issueKey: 'WEB-42' }),
    )
  })

  it('switches the project when a full key is typed', async () => {
    const { onSubmit, issueInput } = renderEditor(
      { ...emptyDetails, projectKey: 'WEB' },
      async () => [],
    )
    type(issueInput, 'api-12')
    expect(issueInput.value).toBe('12')

    await save()
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ projectKey: 'API', issueKey: 'API-12' }),
    )
  })

  it('refuses search text that is not an issue', async () => {
    const { onSubmit, issueInput } = renderEditor(emptyDetails, async () => [])
    type(issueInput, 'login bug')
    await save()
    expect(await screen.findByText(/Pick an issue, or type its number or key/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})
