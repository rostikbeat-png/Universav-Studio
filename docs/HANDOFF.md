# Universal Studio 0.18: technical handoff

State of 28 December 2026, after an audit of the code and history. The commit that contains this version of the file is the reference point. Step statuses live in [migration-plan.md](../ai-context/migration-plan.md), the structure of the code in [architecture.md](../ai-context/architecture.md). If this file and the code disagree, trust the code.

## 1. Where the project stands

Browser DAW with an AI CoProducer. The same code gives an offline page (`dist/Studio.html`, IndexedDB) and a server (Node 24, SQLite, optional Docker).

| Area | State |
| --- | --- |
| Server TypeScript (phase 2) | Done. Compiled to ESM by `tsc` |
| Pure browser logic in TypeScript (phase 3) | Done. `src/core/`, `src/separate-signal.ts` |
| React panels (phase 4) | 4.0 to 4.11 done, 4.12 open |
| Vite build (5.1) | Done. See the limits below |
| Docker | Works in CI. Loopback port, non-root user |
| Release (5.2, phase 6) | Not started. No tags, no GitHub Releases |

React is a display layer today. State belongs to the typed stores (`document-store`, `edit-history`, `editor-selection`, `editor-navigation`) and to legacy globals.

What is left of the legacy architecture:

- `render()` in `src/desktop.js` rebuilds the page through `innerHTML` after most edits.
- `src/bridge.js` connects React with the global scope.
- `p` and `rev` are read aliases for the document store. The audio engine compares documents by identity, so do not remove the aliases only for appearance.
- About 8,100 lines in `src/*.js` share one scope. The plugin in `vite.offline.config.mjs` joins them as text and removes `export` with a regular expression. Vite itself bundles only HTML, CSS and React. The step depends on `stripTypeScriptTypes`, an experimental Node function.

Apple sign-in was removed on purpose. Do not restore it without a request.

## 2. What was checked

| Check | Result |
| --- | --- |
| `npm ci` and `npm run build` in a clean clone | Same bytes as the committed `dist/Studio.html`, with LF and with CRLF sources. Before this commit the result depended on the line endings of `offline/index.html`, so CI on Linux would have rejected `e807e29` |
| `npm test` | `RESULT: all 32 checks green` |
| `test:unit`, `test:server`, `test:audio` | 15/15, 13/13, 2/2 |
| `test:browser` | Every block prints PASS |
| `npm audit` | 0 vulnerabilities |
| GitHub Actions, including Docker | Green for `8ead23c`. Later commits were not pushed when this file was written |

Local runs used Node 26. CI uses Node 24.

Not checked: Docker on the local computer, real Google sign-in, live AI providers, VST3, sound by ear, Safari and Firefox.

`build.py` calls the same Vite config. The parity check therefore proves that a repeated build is stable, not that two builders agree.

## 3. Known problems

P0: none found.

### P1, before a release

1. **Two offline tabs overwrite each other.** `save()` in `src/io.js` writes the whole project without a version check. An older copy removed a note in a test.
2. **A failed server save does not retry.** `drain()` in `src/account.js` keeps the change in memory. The next attempt needs another edit, a hidden tab or the project page. In a test nothing was sent for 12 seconds.
3. **Recorded takes are shifted.** `record()` in `src/io.js` starts playback 12 to 31 ms after the recorder and places the take at the start of the bar. The device latency (20 to 60 ms by the browser estimate) is displayed but not used.
4. **Edits are slow in large projects.**

   | Project | One edit | JSON saved per edit |
   | --- | --- | --- |
   | 8 tracks, 420 notes | 41 ms | 0.1 MB |
   | 24 tracks, 11,500 notes | 259 ms | 2.8 MB |
   | 60 tracks, 59,000 notes | 1,239 ms | 14.6 MB |

5. **Server projects hold at most 32 MiB of base64 audio**, about 2 min 20 s of 16-bit 44.1 kHz stereo WAV in total.
6. **Personal data in public Git history.** The current files are clean, the old commits are not. The owner decides about rewriting history.

### P2

- The compressor delays its track by 6 ms relative to the others.
- The `limit` effect is a hard clip without oversampling. A 7 kHz tone gave an alias at 13 kHz, 22.6 dB below the tone.
- The offline page does not ask for persistent storage, so the browser may delete projects.
- The project worker gets a full copy of the project on every offline save and nobody reads the answer (plan step 0.6, owner decides).
- `dist/Studio.html` is 8 MB in every commit that changes it (plan step 5.2, owner decides).

### P3

- Unused `impulse`, `ir` and `limiter` in `src/audio.js`.
- Old `tests/sound-chrome-*` folders can stay on disk after interrupted runs. Git ignores them.

## 4. Next work

1. Safe saving, plan step 6.1. Start with a failing test for two offline tabs.
2. Recording and mix timing, 6.2.
3. Speed together with step 4.12, then 6.4 and 6.5.

Decisions for the owner: Git history (0.4), the project worker (0.6), database move and old scripts (1.3 to 1.5), distribution of `dist/Studio.html` (5.2).

## 5. Rules that are easy to break

- Never edit `dist/Studio.html` by hand. Commit it together with the source change that produced it.
- Change the project only through `commit()`. It gives undo, autosave and rollback.
- `account.js` stays last in the `modules` list, because its last line starts the app.
- Do not rename the IndexedDB database, the localStorage keys or the Docker volume. Users would see an empty project list.
- Secrets and personal values live in the environment or in `.env`, which Git ignores. `legacy/Start-Google-Free.ps1` needs `STUDIO_AI_OWNER_EMAIL` and `STUDIO_GOOGLE_PROJECT_ID`.

## 6. Commands

```sh
npm ci
npm run build
npm run typecheck
npm test                 # verifier
npm run test:unit
npm run test:server
npm run test:browser     # needs Chrome
npm run test:audio       # needs Chrome
npm start                # server on http://127.0.0.1:8767/
```

Docker: see [DOCKER.md](DOCKER.md). Never run `docker compose down -v`.
