import { queryOptions, useQuery } from '@tanstack/react-query'

import { jiraRequest } from '@/lib/jira-client'

import type { JiraUser } from '../types'

export const getMyself = () => jiraRequest<JiraUser>('/rest/api/3/myself')

export const getMyselfQueryOptions = () =>
  queryOptions({
    queryKey: ['jira', 'myself'],
    queryFn: getMyself,
  })

export const useMyself = ({ enabled = true } = {}) =>
  useQuery({ ...getMyselfQueryOptions(), enabled })
