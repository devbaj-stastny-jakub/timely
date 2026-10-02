import { openUrl } from '@tauri-apps/plugin-opener'
import { cn } from 'cn'
import type { ComponentProps } from 'react'

/** Opens `href` in the default browser; plain links would navigate the app's webview. */
export function ExternalLink({
  href,
  className,
  onClick,
  ...props
}: ComponentProps<'a'> & { href: string }) {
  return (
    <a
      href={href}
      className={cn('underline underline-offset-4 hover:text-foreground', className)}
      onClick={(event) => {
        event.preventDefault()
        void openUrl(href)
        onClick?.(event)
      }}
      {...props}
    />
  )
}
