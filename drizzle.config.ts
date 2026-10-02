import { homedir } from 'node:os'
import { join } from 'node:path'

import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/lib/db/schema.ts',
  // Bundled into the app and applied on startup by src/lib/db/migrate.ts.
  out: './drizzle',
  // The app's live database, for `drizzle-kit studio`.
  dbCredentials: {
    url: join(homedir(), 'Library/Application Support/cz.timely.desktop/timely.db'),
  },
})
