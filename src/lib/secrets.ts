import { invoke } from '@tauri-apps/api/core'

import { SECRET_KEYS } from '@/config/constants'

// Backed by the macOS Keychain, see src-tauri/src/secrets.rs.
export type SecretKey = (typeof SECRET_KEYS)[keyof typeof SECRET_KEYS]

export const getSecret = (key: SecretKey) => invoke<string | null>('secret_get', { key })

export const setSecret = (key: SecretKey, value: string) =>
  invoke<void>('secret_set', { key, value })

export const deleteSecret = (key: SecretKey) => invoke<void>('secret_delete', { key })
