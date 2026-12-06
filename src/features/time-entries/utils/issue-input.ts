/** `PROJ-123` → project key + issue number. */
export const issueKeyPattern = /^([A-Z][A-Z0-9_]*)-(\d+)$/

const numberPattern = /^\d+$/

/**
 * What the issue field asks the search for: a number is looked up as an issue of the selected
 * project; anything else searches every project by key and title. Empty asks for suggestions for
 * the selected project (or all of them).
 */
export function issueSearchParams(input: string, projectKey: string | null) {
  const query = input.trim()
  if (!query) return { query: '', projectKey }
  if (numberPattern.test(query) && projectKey)
    return { query: `${projectKey}-${query}`, projectKey }
  return { query, projectKey: null }
}

/** Why the issue field's text can't be saved, or `null` when it can. */
export function issueInputError(input: string, projectKey: string | null) {
  const value = input.trim().toUpperCase()
  if (!value || issueKeyPattern.test(value)) return null
  if (!numberPattern.test(value)) return 'Pick an issue, or type its number or key, like PROJ-123'
  return projectKey ? null : 'Pick a project for this issue number'
}

/**
 * The issue field's text as what gets saved. A full key brings its own project, which wins over the
 * selected one; a number belongs to the selected project. Expects text `issueInputError` accepts.
 */
export function resolveIssueInput(input: string, projectKey: string | null) {
  const value = input.trim().toUpperCase()
  const [, keyProject] = issueKeyPattern.exec(value) ?? []
  if (keyProject) return { projectKey: keyProject, issueKey: value }
  return { projectKey, issueKey: value && projectKey ? `${projectKey}-${value}` : null }
}
