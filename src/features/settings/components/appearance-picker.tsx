import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { toast } from 'sonner'

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { Appearance } from '@/lib/settings'

import { useSettings } from '../api/get-settings'
import { useUpdateAppearance } from '../api/update-appearance'

const options: { value: Appearance; label: string; icon: typeof SunIcon }[] = [
  { value: 'system', label: 'System', icon: MonitorIcon },
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
]

export function AppearancePicker() {
  const appearance = useSettings().data?.appearance ?? 'system'
  const updateAppearance = useUpdateAppearance({
    onError: (error) => toast.error(`Could not save appearance: ${error.message}`),
  })

  return (
    <ToggleGroup
      variant="outline"
      spacing={0}
      aria-label="Appearance"
      value={[appearance]}
      onValueChange={(value) => {
        // Clicking the pressed option would clear the group; keep one selected.
        const next = options.find((option) => option.value === value[0])?.value
        if (next && next !== appearance) updateAppearance.mutate(next)
      }}
    >
      {options.map(({ value, label, icon: Icon }) => (
        <ToggleGroupItem key={value} value={value}>
          <Icon />
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
