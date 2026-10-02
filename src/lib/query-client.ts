import { QueryClient, type DefaultOptions, type UseMutationOptions } from '@tanstack/react-query'

export const queryConfig = {
  queries: {
    // Data is local (SQLite) or explicitly refreshed; a desktop window regains focus constantly.
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 60 * 1000,
  },
} satisfies DefaultOptions

export const queryClient = new QueryClient({ defaultOptions: queryConfig })

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AsyncFn = (...args: any[]) => Promise<any>

export type ApiFnReturnType<FnType extends AsyncFn> = Awaited<ReturnType<FnType>>

export type MutationConfig<MutationFnType extends AsyncFn> = UseMutationOptions<
  ApiFnReturnType<MutationFnType>,
  Error,
  Parameters<MutationFnType>[0]
>
