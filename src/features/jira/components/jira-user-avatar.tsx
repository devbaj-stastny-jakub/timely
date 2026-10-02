import { UserIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'

import type { JiraUser } from '../types'

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

/** Jira profile photo, falling back to initials, or a generic icon when there is no user. */
export function JiraUserAvatar({
  user,
  size,
  children,
}: {
  user?: JiraUser
  size?: ComponentProps<typeof Avatar>['size']
  /** E.g. an `AvatarBadge` with the connection status. */
  children?: ReactNode
}) {
  return (
    <Avatar size={size}>
      {user && <AvatarImage src={user.avatarUrls['48x48']} alt="" />}
      <AvatarFallback>
        {user ? initials(user.displayName) : <UserIcon className="size-4" />}
      </AvatarFallback>
      {children}
    </Avatar>
  )
}
