import { createContext, use } from 'react'

import type { SearchIssues } from '../types'

/**
 * How the issue field searches, provided by the app layer (`src/app/provider.tsx`). Without a
 * provider the field still takes a typed number or key, just without suggestions.
 */
export const SearchIssuesContext = createContext<SearchIssues | null>(null)

export const useSearchIssues = () => use(SearchIssuesContext)
