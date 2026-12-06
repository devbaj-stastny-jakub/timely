import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import type { ReactNode } from 'react'

import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useSettings } from '@/features/settings/api/get-settings'
import { SearchIssuesContext } from '@/features/time-entries/hooks/use-search-issues'
import { useApplyTheme } from '@/hooks/use-theme'
import { queryClient } from '@/lib/query-client'

import { searchIssues } from './search-issues'

export function AppProvider({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ApplyAppearance />
      <TooltipProvider>
        <SearchIssuesContext value={searchIssues}>{children}</SearchIssuesContext>
        <Toaster position="bottom-right" />
      </TooltipProvider>
      {import.meta.env.DEV && <ReactQueryDevtools buttonPosition="bottom-left" />}
    </QueryClientProvider>
  )
}

/** Light / dark / system from Settings → Appearance. */
function ApplyAppearance() {
  useApplyTheme(useSettings().data?.appearance)
  return null
}
