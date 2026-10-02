import { DatabaseSync } from 'node:sqlite'

type Query = { sql: string; params: unknown[]; method: 'run' | 'all' | 'get' | 'values' }

/**
 * In-memory stand-in for the `db_query` / `db_batch` commands in src-tauri/src/db.rs,
 * returning rows as positional arrays exactly like the Rust side.
 */
export function createMockTauriDb() {
  const sqlite = new DatabaseSync(':memory:')

  const execute = ({ sql, params, method }: Query) => {
    const statement = sqlite.prepare(sql)
    statement.setReturnArrays(true)
    const values = params as (string | number | null)[]
    if (method === 'run') {
      statement.run(...values)
      return { rows: [] }
    }
    if (method === 'get') return { rows: statement.get(...values) ?? null }
    return { rows: statement.all(...values) }
  }

  const invoke = async (command: string, rawArgs: unknown) => {
    // Tauri serializes command arguments as JSON.
    const args = JSON.parse(JSON.stringify(rawArgs))
    switch (command) {
      case 'db_query':
        return execute(args as Query)
      case 'db_batch': {
        sqlite.exec('BEGIN')
        try {
          const results = (args.queries as Query[]).map(execute)
          sqlite.exec('COMMIT')
          return results
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      }
      default:
        throw new Error(`Unexpected command: ${command}`)
    }
  }

  return { sqlite, invoke }
}
