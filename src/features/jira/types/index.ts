export type JiraUser = {
  accountId: string
  displayName: string
  /** Hidden when the user's Atlassian profile visibility settings restrict it. */
  emailAddress?: string
  timeZone?: string
  active: boolean
  avatarUrls: Record<'16x16' | '24x24' | '32x32' | '48x48', string>
}

/** Item of `GET /rest/api/3/project/search`. */
export type JiraProjectResponse = {
  id: string
  key: string
  name: string
  projectTypeKey?: string
  avatarUrls?: Partial<Record<'16x16' | '24x24' | '32x32' | '48x48', string>>
}

export type JiraProjectsPage = {
  values: JiraProjectResponse[]
  isLast: boolean
  total?: number
}
