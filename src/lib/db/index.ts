import { invoke } from '@tauri-apps/api/core'
import {
  drizzle,
  type AsyncBatchRemoteCallback,
  type AsyncRemoteCallback,
} from 'drizzle-orm/sqlite-proxy'

import { migrate } from './migrate'
import { relations } from './relations'

export * from './schema'

// SQLite runs in the Rust process (src-tauri/src/db.rs); Drizzle talks to it through the proxy driver.
const query: AsyncRemoteCallback = (sql, params, method) =>
  invoke('db_query', { sql, params, method })

const batch: AsyncBatchRemoteCallback = (queries) => invoke('db_batch', { queries })

let ready: Promise<void> | undefined
const migrated = () => (ready ??= migrate(query, batch))

export const db = drizzle(
  async (sql, params, method) => {
    await migrated()
    return query(sql, params, method)
  },
  async (queries) => {
    await migrated()
    return batch(queries)
  },
  { relations },
)

export type Db = typeof db
