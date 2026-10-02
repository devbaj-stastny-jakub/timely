import { createRouter } from '@tanstack/react-router'

import { MainErrorFallback } from '@/components/errors/main-error'
import { PageSpinner } from '@/components/layouts/page-spinner'
import { queryClient } from '@/lib/query-client'

import { routeTree } from './route-tree.gen'

export const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  // Let TanStack Query own caching; the router always calls loaders.
  defaultPreloadStaleTime: 0,
  defaultPendingComponent: PageSpinner,
  defaultErrorComponent: MainErrorFallback,
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
