import type { ReactNode } from 'react'

/** Centered, readable column of sections for form- and list-like pages. */
export function ContentLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-3xl flex-col gap-6 px-5 py-5">{children}</div>
}
