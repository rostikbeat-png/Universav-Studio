# Architecture

Current implementation of 0.18. See [dependency map, proposed contracts and migration checks](architecture-foundation.md) for the baseline and next steps. If the code and this file disagree, trust the code and fix this file.

## Build

`vite-build.mjs` uses Vite to bundle the React portion and joins CSS, `src/pack.json` (7 MB of sounds), `src/fflate.js`, `src/mix-plan.mjs`, the TypeScript files listed in `typed` and the legacy scripts into `dist/Studio.html`. `build.py` only starts `vite-build.mjs`. `src/project-worker.js` goes into the page as text and runs in a Web Worker. The server reads `dist/Studio.html` once at start and changes three strings in it (title, `data-local`, network permission).

Browser TypeScript modules have no imports. The build erases types and removes top-level export prefixes before joining the scripts. Keep the public names unique. Unit tests import these modules directly without loading the editor. Use `npm run test:unit` to check them and the integrated session.

Node 24 is the CI baseline. Run `npm ci` for TypeScript and Node development types. There are no npm runtime dependencies. Use `npm test` for the verifier, `npm run test:compiled` for the [compiled server check](../docs/SERVER-BUILD.md) and `npm run test:full` for the verifier plus Chrome integration and audio suites. Docker runs separately in CI.

## Browser code

Legacy scripts share one global scope. The order in `vite-build.mjs` matters. A file can use later names only inside functions. `account.js` is last because its last line starts the app.

Vite bundles `web/main.tsx` and React into a second inline script. The offline build still uses one file. Run `npm ci` before the first build. The help dialog mounts through `<studio-help-dialog>` and unmounts on close. Components read editor state through `web/bridge.ts`. The legacy implementation in `src/bridge.js` notifies subscribers after rendering or editing in place.

An isolated proof build is available as `npm run build:vite-proof` via `vite.proof.config.mjs`. It writes only under ignored `node_modules/.vite-proof`; the canonical offline build is `npm run build` / `node vite-build.mjs`.

| Files | Job |
| --- | --- |
| `core/project-time.ts` | Section lookup, duration and loop bounds. The legacy `cycleRange()` in desktop.js supplies the current editor state. |
| `separate-signal.ts` | Four-layer stereo separation on PCM arrays. The dialog, cancellation and WAV export remain in separate.js. |
| `music.js` | Project model, composing rules, `$`, `esc`, `copy` |
| `core/edit-history.ts` | Typed undo and redo stacks. Retains 18 edits in memory and exports the last 12 undo entries in the existing offline format. |
| `core/document-store.ts` | Owns active document, revision and session status. Normal edits preserve document identity for playback. Opening, restoring and applying an approved replacement publish a new reference. The dashboard placeholder is inactive. |
| `core/editor-selection.ts` | Track, clip, focused note and multi-selection. Selection stays out of project files and undo snapshots. Restore rechecks track and clip bounds. |
| `core/editor-navigation.ts` | Typed owner for tab, pane, bar, scope and panel layout. Legacy scripts read and write compatibility globals while the store remains the source of truth. |
| `web/bridge.ts` | Typed external-store subscriptions include narrow `useStudioSelector` subscriptions and key selectors for in-place project snapshots, reducing unrelated React rerenders. |
| `io.js` | Connects the stores to legacy readers via `p` and `rev`. Handles session save, import/export and recording. Failed mutations restore the previous document. Persistence and rendering failures leave the published document and history together. Save, creation stamps, undo restore, recording/import and several async checks use `documentStore.project` and `documentStore.revision` directly; temporary aliases remain for compatibility and the audio engine's identity-critical live-document reads. Session/account identity, journal and export reads use the store directly where safe, including bridge MIDI/JSON export and keyboard export. |
| `audio.js` | Web Audio: `play`, `stop`, `graph`, `bounce` (render to file) |
| `ui.js` | HTML helpers `btn`, `ib`, `choose`, `modal`, `notify`, `fail`, keyboard |
| `web/islands/StudioHeader.tsx`, `Transport.tsx` | Header, project title, undo/redo, playback, tempo, key and meter elements. BPM commits on native change. |
| `web/islands/Timeline.tsx`, `web/timeline.ts` | The timeline mounts as one React root. Its ruler, toolbar, track controls, MIDI previews and audio waveforms share the typed TimelineActions bridge. |
| `desktop.js` | `render()`, timeline mounting, clip drag and collision checks, side panel. `transportUI()` and `showMaster()` in `mixing.js` update the play icon, time and meters directly during playback. |
| `web/islands/`, `web/editor.ts` | Editor tabs, lyrics, instrument controls, effects, audio clips, slice pads, note controls, piano roll and drum grid. EditorActions defines their bridge contract. |
| `editor.js`, `roll.js`, `mixing.js` | Editor mounting, selection, drag and resize gestures, guarded edits, playback updates and mixer operations. Audio decoding and the scheduler stay outside React. |
| `desk.js`, `panels.js`, `online.js` | Sound browser, library, export dialog, online sounds |
| `session.js`, `account.js` | Project home page; server mode: sign-in, sync, sharing (`localDesk`) |
| `coproducer.js`, `producer.js`, `producer-actions.js`, `handoff.js` | Assistant: rules, AI plans, preview, apply |
| `analysis.js`, `audio-tools.js`, `mastering.js`, `separate.js` | Sound analysis and processing |
| `i18n.js`, `english.js` | `tr()` and the English dictionary. Ukrainian text is the key |
| `icons.js`, `fflate.js`, `pack.json` | Icons, ZIP library and sounds. Do not read them, they are huge |

The code runs in sloppy mode, because the `"use strict"` lines are not at the start of the joined script. Real modules are strict, so an assignment to an undeclared name starts to throw there.

## Project format

Version field `v: 2`. Times are in sixteenth notes: `s` start, `d` length, `n` MIDI pitch, `v` velocity 0 to 1. One bar is 16. A project has at least 6 tracks with fixed roles. Built-in sounds have ids like `v284`. User sounds start with `u` and are stored in `assets` as base64. The exact rules are in `validate()` in `server/projects.ts`.

The server entry point is `server/main.ts`. Run `npm start` to compile and start `.server-build/server/main.js`. Docker runs the compiled `server/main.js`.

## Storage

| Mode | Where |
| --- | --- |
| Offline | IndexedDB `UAStudio2` (stores `music`, `audio`) and localStorage keys `us2.*`, `us.language` |
| Server | SQLite, path in `STUDIO_DB_PATH`, otherwise `studio-local.sqlite` in the repository root. In Docker: volume `studio-data`, file `/data/studio-local.sqlite` |

SQLite runs in WAL mode. New data can sit in the `-wal` file next to the database. A copy of the `.sqlite` file alone can be empty: stop the server and copy all files that start with the database name.

Offline data belongs to the page address. If the file moves or the address changes, the browser shows an empty project list. Do not change the database name or keys.

## Server facts that surprise people

- It accepts one exact address and answers 403 to any other. Without Docker it is `http://127.0.0.1:8767`. In Docker `STUDIO_LOCAL_ORIGIN` makes it `http://localhost:8767`. Google sign-in depends on this address.
- The port 8767 is fixed in code. `STUDIO_HOST` changes only the network interface it listens on.
- In server mode the security policy of the page blocks the project worker. Only the offline page uses it, and nobody reads its answers yet.
- It imports `src/mix-plan.mjs`, so it does not run without `src/`.
- VST3 works only on Windows with files in `.vst-env`.
- `STUDIO_HTTPS_ORIGIN` switches on public mode: secure cookies, no password registration, no free AI engines.
- AI is off until it is configured. Every provider has its own conditions in `provider.ts` and `free-providers.ts`.
