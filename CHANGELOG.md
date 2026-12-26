# Changelog

All notable changes to Mailowo. Newest first.

## [0.5.1] - 2026-12-26

- Updates install without the setup wizard: click "Restart" in Settings and Mailowo comes back on its own.
- Mailowo now always installs for the current user only, so updates no longer ask for administrator permission. If your copy is in Program Files, this update moves it and Windows asks for permission one last time. Accounts, sign-ins and settings stay. A Mailowo icon pinned to the taskbar may need to be pinned again.
- The Mailowo entry in Claude Desktop is corrected automatically after the move. Restart Claude once to reconnect.

## [0.4.5] - 2026-12-15

- Fixed unread counts of background accounts not being included in the taskbar and tray total.
- More reliable new mail checks for sleeping Gmail accounts.

## [0.4.4] - 2026-12-15

- Fixed the Gmail unread counter disappearing when a folder other than Inbox is open.

## [0.4.3] - 2026-12-15

- Fixed the Outlook unread counter showing an inflated number for some mailboxes.

## [0.4.2] - 2026-12-15

- Fixed the highlight of the active account in the sidebar.

## [0.4.1] - 2026-12-15

- Keyboard shortcuts: Ctrl+1–9 switches between accounts, Ctrl+Tab / Ctrl+Shift+Tab goes to the next or previous one, Ctrl+R reloads the current account.

## [0.4.0] - 2026-12-15

- Sync accounts and settings between computers through a private GitHub Gist (Settings > Sync).
- Passwords and sign-in sessions are never synced and stay on each computer.

## [0.3.0] - 2026-12-15

- Claude integration via MCP: Claude Desktop and Claude Code can check unread mail, search and summarize your inbox. Read-only and off by default.
- Optional IMAP access per account, with a connection test. Passwords are encrypted by Windows.

## [0.2.0] - 2026-12-15

- English and Polish interface.
- Light/dark mode toggle in the sidebar.
- Refreshed design.
- Gmail notifications now show the sender and subject.

## [0.1.3] - 2026-12-15

- Outlook and webmail sign-in now stays inside the app instead of opening an external browser.
- The passkey prompt no longer pops up on its own during sign-in.

## [0.1.2] - 2026-12-14

- Improved sign-in for Google and Microsoft accounts.
- Added a Google sign-in compatibility mode to the account menu.

## [0.1.1] - 2026-12-14

- Fixed Google blocking sign-in inside the app.

## [0.1.0] - 2026-12-14

- Gmail, Outlook and any webmail in separate tabs, each with its own session.
- Unread counters on tabs, on the taskbar and in the system tray.
- New mail notifications.
- Unused tabs go to sleep while mail is still checked in the background.
- Account icons, drag-and-drop reordering, start with Windows.

## [0.0.3] - 2026-12-14

- Update check fixes.

## [0.0.2] - 2026-12-14

- Fixed the app freezing when the update server could not be reached.

## [0.0.1] - 2026-12-13

- Initial release.
