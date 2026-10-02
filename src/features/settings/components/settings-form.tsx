import { useForm } from '@tanstack/react-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { settingsSchema } from '@/lib/settings'

import { useSettings } from '../api/get-settings'
import { useUpdateSettings } from '../api/update-settings'

const formSchema = settingsSchema.pick({ jiraSiteUrl: true, jiraEmail: true }).extend({
  jiraApiToken: z.string().trim(),
  timetrackerApiToken: z.string().trim(),
})

type FieldName = keyof z.infer<typeof formSchema>

const fields: {
  name: FieldName
  label: string
  type?: string
  placeholder?: string
  /** Secret fields start empty; this flag in the settings says whether one is stored. */
  storedFlag?: 'hasJiraApiToken' | 'hasTimetrackerApiToken'
}[] = [
  { name: 'jiraSiteUrl', label: 'Jira site', placeholder: 'https://your-company.atlassian.net' },
  { name: 'jiraEmail', label: 'Atlassian account email', type: 'email' },
  {
    name: 'jiraApiToken',
    label: 'Jira API token',
    type: 'password',
    storedFlag: 'hasJiraApiToken',
  },
  {
    name: 'timetrackerApiToken',
    label: 'Timetracker API token',
    type: 'password',
    storedFlag: 'hasTimetrackerApiToken',
  },
]

export function SettingsForm() {
  const settingsQuery = useSettings()
  const updateSettings = useUpdateSettings({
    onSuccess: () => toast.success('Settings saved'),
    onError: (error) => toast.error(error.message),
  })

  const initial = settingsQuery.data
  const form = useForm({
    defaultValues: {
      jiraSiteUrl: initial?.jiraSiteUrl ?? '',
      jiraEmail: initial?.jiraEmail ?? '',
      jiraApiToken: '',
      timetrackerApiToken: '',
    },
    validators: { onSubmit: formSchema },
    onSubmit: async ({ value, formApi }) => {
      const { jiraApiToken, timetrackerApiToken, ...settings } = formSchema.parse(value)
      try {
        await updateSettings.mutateAsync({ settings, jiraApiToken, timetrackerApiToken })
        formApi.setFieldValue('jiraApiToken', '')
        formApi.setFieldValue('timetrackerApiToken', '')
      } catch {
        // Toasted by onError; keep the values so the user can retry.
      }
    },
  })

  return (
    <form
      className="max-w-lg"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        {fields.map(({ name, label, type, placeholder, storedFlag }) => (
          <form.Field key={name} name={name}>
            {(field) => {
              const isInvalid = !field.state.meta.isValid
              const isStored = storedFlag && initial?.[storedFlag]
              return (
                <Field data-invalid={isInvalid}>
                  <FieldLabel htmlFor={field.name}>
                    {label}
                    {storedFlag &&
                      (isStored ? (
                        <Badge className="bg-success/10 text-success">Saved in Keychain</Badge>
                      ) : (
                        <Badge variant="outline">Not set</Badge>
                      ))}
                  </FieldLabel>
                  <Input
                    id={field.name}
                    name={field.name}
                    type={type}
                    autoComplete="off"
                    placeholder={isStored ? 'Stored — leave empty to keep' : placeholder}
                    value={field.state.value}
                    aria-invalid={isInvalid}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  {isInvalid && <FieldError errors={field.state.meta.errors} />}
                </Field>
              )
            }}
          </form.Field>
        ))}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <Field orientation="horizontal">
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Spinner />}
                Save
              </Button>
            </Field>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  )
}
