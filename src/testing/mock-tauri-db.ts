import { DatabaseSync } from 'node:sqlite'

type Query = { sql: string; params: unknown[]; method: 'run' | 'all' | 'get' | 'values' }

/**
 * In-memory stand-in for the `db_query` / `db_batch` / `db_query_readonly` commands in
 * src-tauri/src/db.rs, returning rows as positional arrays exactly like the Rust side.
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
      case 'db_query_readonly': {
        // Rust asks SQLite whether the statement writes; close enough for tests.
        if (!/^\s*(select|with)\b/i.test(args.sql)) throw 'Only read-only statements are allowed'
        const statement = sqlite.prepare(args.sql)
        statement.setReturnArrays(true)
        const rows = statement.all(...(args.params as (string | number | null)[]))
        return {
          columns: statement.columns().map((column) => column.name),
          rows: rows.slice(0, args.limit),
          truncated: rows.length > args.limit,
        }
      }
      default:
        throw new Error(`Unexpected command: ${command}`)
    }
  }

  return { sqlite, invoke }
}
