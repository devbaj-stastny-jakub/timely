<p align="center">
  <img src="docs/assets/banner.png" alt="Timely: track time on your Mac, log it to Jira" width="100%">
</p>

<p align="center">
  <img alt="macOS 13+" src="https://img.shields.io/badge/macOS-13%2B-black?logo=apple">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black">
</p>

**Timely** is a small macOS time tracker for people who log their work in Jira. Start a timer from
the menu bar, tidy up your week on a calendar, and Timely sends the hours to Jira as worklogs through
Everit Timetracker. No more filling in timesheets on Friday afternoon.

<p align="center">
  <img src="docs/assets/screenshot-calendar.png" alt="Week calendar with tracked entries" width="100%">
</p>

## Features

- ⏱️ **Menu bar timer**: the running time sits next to the clock. Start and stop it from the menu
  or from any app with a global shortcut (<kbd>⌃</kbd><kbd>⌥</kbd><kbd>T</kbd>).
- 🗓️ **Week calendar**: drag to create entries on a 15-minute grid, then fill in the Jira issue
  later. Issues are searched as you type.
- 🚀 **Push to Jira**: one click logs the day's entries as worklogs, with Timetracker tags. Timely
  also pushes them each night by itself.
- 📊 **Monthly overview**: hours per day, project and tag, compared with the month before.
- 🤖 **MCP server for agents**: let Claude Code or another agent read, create and summarize your
  entries.
- 🔒 **Local first**: entries live in a SQLite file on your Mac and API tokens in the macOS Keychain.

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshot-overview.png" alt="Monthly overview with charts"></td>
    <td width="50%"><img src="docs/assets/screenshot-settings.png" alt="Settings"></td>
  </tr>
  <tr>
    <td align="center"><sub>Monthly overview</sub></td>
    <td align="center"><sub>Settings</sub></td>
  </tr>
</table>

## Getting started

You need macOS 13+, the Xcode Command Line Tools, Rust (stable), Node 24 and pnpm 10.

```sh
pnpm install
pnpm app:build   # → src-tauri/target/release/bundle/macos/Timely.app
```

Move `Timely.app` to Applications and open it. Then, in **Profile**, connect your accounts:

1. Your Jira Cloud site (`https://<site>.atlassian.net`), email and an
   [API token](https://id.atlassian.com/manage-profile/security/api-tokens).
2. A Timetracker token from **Timetracker → My Preferences → REST API**.

## Development

```sh
pnpm app:dev     # run the app with hot reload
pnpm test        # Vitest; `cargo test` in src-tauri for Rust
pnpm lint && pnpm typecheck
```

Architecture, database, the MCP server and the Jira integration are covered in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## License

[MIT](LICENSE)
