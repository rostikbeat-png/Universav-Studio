# Universal Studio 0.4 — local edition

## Start on Windows

With Node.js 26 available, double-click `Start-Local.cmd` or run `node server/main.mjs 8` from this folder. Wait for the address in the console, open **http://127.0.0.1:8766/** in Chrome, and keep the console open. Ctrl+C stops the process. The server binds only to this numeric IPv4 loopback address. No package installation, network account, API key or build step is required for the included build.

1. Choose **Зареєструватися**. Use a display name, email identifier and a unique password (12–128 characters). There is no email delivery or password reset. Sign out via **Проєкти → Вийти**, especially on a shared browser.
2. Select **+ Порожній**, import your own project, or open a copy of the bundled demo. Clicking a project title in the list opens it. Use the play, pencil and trash icons to preview, rename and delete. Deletion asks for confirmation. The title above the timeline also renames the open project.
3. Use Space for playback, the divider to resize, and the lower tabs for piano roll, mixer and effects. The red record button requires microphone permission. **Експорт** offers JSON, MIDI, WAV and stems. Ctrl+S writes a portable JSON backup.
4. The dashboard starts with an empty scratch project. Edits schedule a save after 550 ms; **Проєкти → Зберегти** saves immediately. Wait for **Збережено · локально** before closing. A conflict with another tab stops the write. Export pending changes as JSON before discarding them and reopening the current version. Prefer one editor tab per project.

## Data and limits

- The local database `studio-local.sqlite` is created in the project root on first launch. Stop the server before making a filesystem backup. Protect that backup: it includes accounts, session hashes and unencrypted projects. Only `/` and explicit API routes are served. Never share the working directory over HTTP.
- Per profile: 64 projects, 128 MiB of project data including audio (since 0.18 one project may use all of it; before, a save request was limited to 32 MiB with base64). Requests for account actions, rename, delete and reports are limited to 4 KiB. Arrangement bounds include 512 bars, 80 tracks and 250,000 events. Since 0.18 audio is sent once in parts, and later saves send only the project.
- Projects retain tracks, MIDI, sections, mixer, FX, lyrics, takes, log and referenced audio. Audio imported only to the library stays in memory in hosted mode until used in a project. Since 0.18 a sound shared by several projects of one account is stored once, but counts for each of them. The built-in pack is embedded once in the HTML. Undo, redo and snapshots in hosted mode last for the current editing session. Similarity checks use the last 12 saves of distinct editor projects in the tab.
- `Start.cmd` opens the standalone HTML. `python localhost.py` serves that standalone build on loopback port 8765. Both use browser IndexedDB, which is specific to the browser and location. Neither connects to account storage. Transfer with JSON export/import; there is no automatic migration.

## What consumes credits

The numeric server argument sets the daily limit per account (default 8, range 0–100000). For example, stop the server and run `node server/main.mjs 3` for three reports per day. Restarting retains that day's usage. **Аналіз аранжування** costs one credit. A SQLite transaction verifies ownership and version, reads saved events, mute/solo and faders, calculates occupied bars and active tracks, and conditionally debits the account. Reset is at midnight UTC; the display uses local time. No waveform or loudness measurement is implied by this report.

The existing local rule-based producer, audio analysis tools, manual edits and all exports are free. The producer uses no AI service. Legacy connector code remains in source; the 0.4 UI and connection policies disable external requests. There is no subscription, OpenCode or ChatGPT integration, billing, upload service or email delivery.

## Security boundary

Email identifiers are normalized and unique. Passwords use asynchronous scrypt (N=131072, r=8, p=1) with a random 16-byte salt. Sessions use random 32-byte tokens; SQLite retains SHA-256 digests. Session cookies expire after 24 hours, are HttpOnly and SameSite=Strict, and use `/api`. Plain HTTP on 127.0.0.1 omits Secure; the cookie builder adds it for encrypted sockets. This launcher provides no TLS. The server checks Host and mutation Origin, enforces owner-scoped queries and versions, and allows 20 authentication attempts per rolling minute with two concurrent hashes per process.

Use on a trusted PC. Browser tabs in one profile share a session, cookies are not port-isolated, and local processes or people with database access are outside the account boundary. Import only trusted files. Public operation would require a separate security review, HTTPS and secure origin configuration, stronger CSP without inline handlers, verified email and recovery, abuse controls and registration limits, storage isolation, monitoring, backups and recovery drills, and operational hardening. Any future AI service would need its own authorized server integration, consent and cost controls.

## Build and test receipt

Run from the project root. Temporary databases and Chrome profiles are created within `tests/` and removed after the runs.

| Check | Result |
|---|---|
| `python -B build.py` and `node --check` on JS/MJS sources | Passed; one `dist/Studio.html` for both modes |
| `node tests/local.mjs` | Passed on Node 26.13.1: registration, normalized duplicates, wrong password, logout, malformed and oversized requests, origin, unauthenticated access, two-account isolation, CRUD/restart, stale writes, concurrent quota exhaustion, UTC reset and throttling |
| `node tests/browser.mjs` | Passed in installed headless Chrome via a private debugging pipe: hosted auth, save/rename, undo/redo, impulse import/reopen, report, WAV mix, stem ZIP, silent MediaRecorder stream, mixer, playback, delete, embedded demo and FX; offline MIDI round trip, piano-roll drag, resizing/layout checks and rule-based plan |

`tests/interface.py` and `tests/workflow.py` could not start because Python Playwright is absent. `mido` is also absent. `tests/smoke.py` writes demo files, so it was skipped. No packages were installed. The browser test uses synthetic audio and does not verify physical microphone latency, real devices, or every legacy interaction.
