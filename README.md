# Timely

Personal macOS time tracker. Tracks work locally and pushes entries to Jira Cloud as worklogs,
which Everit Timetracker picks up automatically.

Stack: Tauri 2 · React 19 · TanStack Router (file-based) · TanStack Query · TanStack Form ·
shadcn/ui (Base UI, `base-nova`) · Tailwind 4 · Drizzle ORM v1 (RC) · SQLite · Vite 8.

## Prerequisites

- macOS 13+, Xcode Command Line Tools
- Rust (stable), Node 24, pnpm 10

## Commands

| Command                                  | What it does                                                     |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `pnpm install`                           | Install JS deps                                                  |
| `pnpm app:dev`                           | Run the desktop app with hot reload (Vite on :1420 + Tauri)      |
| `pnpm app:build`                         | Build `src-tauri/target/release/bundle/macos/Timely.app`         |
| `pnpm lint`                              | ESLint, including feature boundary rules                         |
| `pnpm typecheck`                         | `tsc -b`                                                         |
| `pnpm test`                              | Vitest (JS) — Rust: `cargo test` in `src-tauri`                  |
| `pnpm db:generate`                       | Generate a migration from `src/lib/db/schema.ts` into `drizzle/` |
| `pnpm db:studio`                         | Drizzle Studio on the app's live database                        |
| `pnpm dlx shadcn@latest add <component>` | Add a shadcn component to `src/components/ui`                    |

`pnpm dev` runs only the Vite frontend in a browser; Tauri APIs (DB, Keychain, HTTP) are not
available there, so use `pnpm app:dev` for real work.

## Persistence (macOS only)

| What                                                  | Where                                                                                            | How                         |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------- |
| Time entries, cached Jira projects + Timetracker tags | `~/Library/Application Support/cz.timely.desktop/timely.db`                                      | Drizzle → Rust `rusqlite`   |
| Preferences (Jira site, appearance)                   | `~/Library/Application Support/cz.timely.desktop/settings.json`                                  | `tauri-plugin-store`        |
| Jira / Timetracker API tokens                         | Login Keychain, service `cz.timely.desktop`, accounts `jira-api-token` / `timetracker-api-token` | `security-framework` (Rust) |

### Database

- Schema: `src/lib/db/schema.ts` (camelCase in TS, snake_case in SQLite via `sqliteTableCreator`).
- Drizzle runs in the webview with the `sqlite-proxy` driver; queries go to the `db_query` /
  `db_batch` Tauri commands (`src-tauri/src/db.rs`), which return rows as positional arrays.
  `db.batch([...])` runs in a single SQLite transaction — prefer it over `db.transaction()`.
- Migrations: change the schema, run `pnpm db:generate`, commit the new `drizzle/<timestamp>_<name>/`
  folder. On startup `src/lib/db/migrate.ts` applies pending ones (bundled by Vite) and records them
  in drizzle's `__drizzle_migrations` table. Never edit an applied migration.
- Tests run the real queries against in-memory `node:sqlite` (`src/testing/mock-tauri-db.ts`).

## Menu bar

Timely lives in the macOS menu bar (`src-tauri/src/status_bar.rs`): the running timer's elapsed
time next to the icon, and a menu to start / stop it or open the window. Closing the window only
hides it, so the timer, daily sync and nightly push keep running (background throttling is off in
`tauri.conf.json`); the Dock or menu bar icon brings it back. Quit from the menu bar or with ⌘Q.

## Timer shortcut and HUD

A global shortcut (⌃⌥T by default, changed or turned off in Settings) starts / stops the timer
from any app. The webview registers it (`src/lib/global-shortcut.ts`) and confirms each toggle with
a small HUD at the top of the screen under the mouse: a separate transparent, click-through window
(`overlay.html`, `src/overlay`) that Rust turns into a non-activating `NSPanel`
(`src-tauri/src/overlay.rs`), so it shows over full-screen apps without taking focus.

## MCP server (agents)

Settings → MCP server turns on a local [MCP](https://modelcontextprotocol.io) server so agents such
as Claude Code can read and change entries; "How to connect" shows the `claude mcp add` command.

- Transport: Streamable HTTP with JSON responses (no SSE) on `127.0.0.1:47821/mcp`
  (`47822` in dev builds), behind a bearer token kept in the Keychain (account `mcp-token`).
  Requests with an `Origin` header (browsers) are refused.
- Rust (`src-tauri/src/mcp.rs`) is only the transport: `tools/list` and `tools/call` go to the
  webview as `mcp://request` events and come back through `mcp_respond`. The tools
  (`src/app/mcp/tools.ts`) call the same feature functions as the UI, so its rules hold, and the
  window refetches entries an agent changes. The server runs only while the app does.
- Tools: `get_status`, `list_time_entries`, `get_time_entry`, `summarize_time`,
  `create_time_entry`, `update_time_entry`, `delete_time_entry`, `start_timer`, `stop_timer`,
  `push_worklogs`, `list_projects`, `list_tags`, and `run_sql` (one read-only statement on a
  separate read-only connection, `db_query_readonly`).

## Jira / Everit Timetracker

- Jira Cloud REST v3 with Basic auth (`email:api-token`, classic unscoped token from
  [id.atlassian.com](https://id.atlassian.com/manage-profile/security/api-tokens)). Tokens expire
  (max 1 year); a 401 means create a new one.
- Worklogs are pushed through the Timetracker API
  (`https://jttp-cloud.everit.biz/timetracker/api/latest/public`, `x-everit-api-key` header with a
  personal token from Timetracker → My Preferences → REST API; `src/lib/timetracker-client.ts`):
  `POST /worklog` with issue key, work date + start time (`x-timezone`), duration and tag ids.
  Timetracker creates the Jira worklog itself and returns its id. The entry's title is a local
  note and is not sent. Deleting a pushed entry first deletes its worklog
  (`DELETE /worklog?jiraWorklogId=…`; one already gone counts as deleted) ([Worklog API](https://stagil.atlassian.net/wiki/spaces/TCDS/pages/3148743795),
  [Tags API](https://stagil.atlassian.net/wiki/spaces/TCDS/pages/3148743822)).
- An entry is ready to push once it is finished and has an issue. Company rule: only today's and
  yesterday's entries may be logged, never future ones (`src/features/time-entries/utils/pushable.ts`;
  the 12 h/day limit is not enforced). A floating Push pill at the bottom of those two day columns
  pushes the day's ready entries; `src/app/use-nightly-push.ts` pushes them every night
  at 23:00 (`AUTO_PUSH_HOUR`) while the app runs, catching up a missed night on the next run, and
  retries a failed night hourly (status in Settings). All pushes go through one queue in
  `src/app/push-worklogs.ts` that re-reads entries first, so none is logged twice.
- Jira projects (`GET /rest/api/3/project/search`) and Timetracker tags (`GET /tag`) are cached in
  SQLite for pickers; project avatars need Jira credentials, so the sync downloads them as `data:`
  URLs. Each sync replaces the whole list in one transaction; `sync_state` records
  the last success/failure (`src/lib/sync-state.ts`). `src/app/use-daily-sync.ts` syncs whatever is
  a day old while the app runs (failures retry after an hour); Settings has manual Sync buttons.
- Requests go through `tauri-plugin-http` (Rust side), so CORS does not apply. Allowed hosts are in
  `src-tauri/capabilities/default.json`.

## Project structure

Follows [Bulletproof React](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md):

```
drizzle/                # generated SQL migrations (committed)
src/
  app/                  # application layer: provider, router, routes
    routes/             # TanStack Router file routes (route-tree.gen.ts is generated)
      -components/      # route-level components composing several features ("-" = not a route)
  components/
    ui/                 # shadcn components (generated; lint-relaxed)
    layouts/ errors/
  config/               # constants
  features/
    time-entries/       # timer, week calendar (drag to create, 15-min grid), local entries
    jira/               # Jira REST: myself, worklogs, projects cache
    timetracker/        # Everit Timetracker REST: tags cache
    settings/           # connection form, appearance, disconnect
      api/              # query/mutation fns + hooks
      components/
      types/
      utils/
  hooks/                # shared hooks
  lib/                  # preconfigured infra: db, settings store, keychain, jira client, query client
  testing/
  utils/                # pure helpers
src-tauri/              # Rust shell: SQLite proxy, Keychain commands, menu bar timer, plugins
```

Import rules (enforced by `import-x/no-restricted-paths`):

- a feature never imports another feature — compose them in `src/app`
- `features` never import from `app`
- shared code (`components`, `hooks`, `lib`, `utils`) never imports `features` or `app`
- use the `@/` alias for anything outside the current feature
