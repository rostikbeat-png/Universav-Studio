# Migration plan

Updated for version 0.18 (27 December 2026).

Do the steps in order. One step = one branch = one review. Mark a step with `[x]` only when its check passes. If a step says **ask**, the project owner decides.

## Decisions

| Topic | Decision | Why |
| --- | --- | --- |
| Way of working | Replace piece by piece, the old app always works | 12,000 lines cannot be rewritten safely at once |
| Server start | Docker Compose instead of `legacy/` scripts | Same start on every computer |
| Offline version | Stays one HTML file, no Docker needed | Main feature for users |
| UI | React islands + TypeScript first; final UI/state architecture is decided after islands prove safe | Migrates pieces without rewriting all legacy UI at once |
| Node | 24 LTS in Docker, CI and development | Runtime/direct `.ts` support must be verified per command; production server compile mode is decided before server `.ts` rollout |
| Server | Plain Node, files become `.ts` one by one, with a production build policy agreed before rollout | Its security checks work and are tested. A framework would risk them for little gain |
| Database | SQLite stays | One user computer, small data |
| Package manager | npm | Comes with Node |

The owner can change a decision. Then change this table first.

## Phase 0. Safety net

- [ ] **0.1 `.gitignore`** with these lines: `node_modules/`, `.env`, `.env.*`, `!.env.example`, `*.sqlite*`, `.vst-env/`, `.DS_Store`, `tests/local-*/`, `tests/chrome-*/`, `tests/audio-chrome-*/`.
  Check: `git status` is clean after running tests.
- [x] **0.2a `package.json`** exists since 0.18.
- [ ] **0.2b `npm test`** should use `node .agents/skills/verify/scripts/verify.mjs` for the repository safety check. The verifier and full suite are not synonyms: document its scope and run full browser/server suites separately in CI. Add `"engines": {"node": ">=24"}` and `.nvmrc` with `24`.
  Check: `npm test` is green.
- [ ] **0.3 Browser tests on every system**: replace the fixed Chrome path in `tests/browser.mjs`, `tests/audio-tools.mjs`, `tests/sound-browser.mjs` with one shared helper that uses `CHROME_PATH` or the usual places (copy the list from `smoke.mjs`). In `tests/browser.mjs` replace each of the four `NAME.close();` for `app`, `qapp`, `gapp`, `fapp` with `NAME.close();NAME.closeAllConnections();`, otherwise it can hang. The 320 px sign-in page and the outdated selectors are already fixed in 0.18.
  Check: all three files print `PASS` and exit 0.
- [ ] **0.4 Personal data (ask)**: `legacy/Start-Google-Free.ps1` contains an email, a Google project id and local paths. Its own comment says it must not be distributed. Deleting it does not remove it from Git history. The owner decides about history.
- [x] **0.5a CI** exists since 0.18: `.github/workflows/ci.yml`.
- [ ] **0.5b CI tests too little**: do not replace CI only with the current verifier if that hides the full suite. Add separate build, Node unit/server, full browser integration and Docker jobs; helper-only files must not be counted as standalone tests.
  Check: the CI log contains `RESULT: all`.
- [ ] **0.6 Project worker (ask)**: `src/project-worker.js` gets a full copy of the project and its history on every offline save, but nobody reads its answer. It costs time and gives nothing yet. The owner decides: use the answer or remove the worker.
- [ ] **0.7 Version text**: titles, start message and tests still say 0.17. Change them together, search for `0.17`.

## Phase 1. Docker (skill `dockerize`)

- [x] **1.1** Dockerfile, compose.yaml, health check, `docs/DOCKER.md` exist since 0.18.
- [ ] **1.2** Close the gaps, step 1 of the skill. Default Docker exposure stays loopback; LAN/public exposure is an explicit opt-in with origin/TLS review. Check: 1f of the skill.
- [ ] **1.3** The owner moves keys to `.env` and signs in with Google. Check: the owner confirms.
- [ ] **1.4** Move the existing database (ask).
- [ ] **1.5** Update the docs, then delete the replaced scripts (ask). `Start-VST3.cmd` stays while VST3 is needed.

## Phase 2. Server to TypeScript (skill `migrate-to-typescript`, part A)

- [x] **2.1** Install `typescript` and `@types/node`, add `tsconfig.json`. Check: `typecheck` appears in `verify`.
- [x] **2.2** One file per step, in the order from the skill:
  brief [x], action-protocol [x], projects [x], library [x], vst [x], oidc [x], oauth [x], free-providers [x], provider [x], sounds [x], ai [x], main [x].

## Phase 3. Pure browser logic to TypeScript (same skill, part B)

- [x] **3.1** `separateSignal`.
- [x] **3.2** MIDI and project JSON code from `io.js`.
- [x] **3.3** Music theory and composing from `music.js`.
- [x] **3.4** WAV and measurement code from `audio.js`, `mastering.js`, `audio-tools.js`.

## Phase 4. UI to React (skill `migrate-ui-to-react`)

Small and independent pieces first.

- [x] **4.0** Setup, no visible change
- [x] **4.1** Help dialog: `helpPanel` in `desktop.js`
- [x] **4.2** Export dialog: `exportsPanel` in `panels.js`
- [x] **4.3** Mixer: `mixing.js`
- [x] **4.4** Reference page: `referencePanel` in `analysis.js`
- [x] **4.5** Library and online sounds: `panels.js`, `online.js`, `desk.js`
- [x] **4.6** Project home page: `session.js`
- [x] **4.7** Sign-in and account screens: `account.js`
- [x] **4.8** CoProducer panel: `coproducer.js`
  - [x] Mode, model selection and engine status
  - [x] Studio tools, reports and action previews
  - [x] Brief, track constraints and consent
  - [x] Arrangement and mix previews, approval and rejection
- [x] **4.9** Header and transport
- [x] **4.10** Editor panes, then the piano roll
  - [x] Editor tabs and section lyrics
  - [x] Track instruments, automation and effects for tracks and master
  - [x] Audio clip controls, takes and slice pads
  - [x] Piano roll, note settings, velocity lane and drum sequencer
- [x] **4.11** Timeline
  - [x] Bar ruler, sections and loop range
  - [x] Arrangement tools, clip actions and zoom
  - [x] Track labels, mixer controls, effect shortcuts and recording arm
  - [x] MIDI and audio clips, waveforms, drag and drop, mute and split
- [ ] **4.12** State from `io.js` moves to a typed store. Remove `render()`, `bridge.js` and the last global names.
  - [x] Typed undo/redo history, indexed restore, offline snapshots and shared edit publication
  - [x] Typed document, revision and active session lifecycle, including approved AI replacements
  - [x] Track, clip and note selection with bounds checks after restore
  - [x] Typed navigation state for tab, pane, bar, scope and panelState, with compatibility aliases for legacy scripts
  - [ ] Remaining legacy readers of p and rev
    - [x] Critical document stamps and staleness checks in audio analysis, CoProducer, local handoff and mastering
    - [x] Offline save and creation stamps, producer actions, account revision checks and async session/VST/import checks
    - [x] Session project identity, rename/trash, journal and export reads
    - [x] Undo/restore, recording/import and hosted account identity reads use the document store where compatibility aliases are not required
    - [x] Export actions and keyboard project export use the document store; legacy import and audio-engine identity stay compatibility-bound
    - [ ] Remaining legacy compatibility readers (identity-critical aliases retained)
  - [ ] Replace full redraws and retire the temporary bridge
    - [x] Typed selector subscriptions for in-place document snapshots and narrow non-audio islands
    - [x] Small React panels, including project-home filters/cards/history, use narrow bridge subscriptions
    - [ ] Audit and approved phased replacement of full render() (owner selected: small non-audio panels and bridge first)
    - [ ] Bridge/render retirement deferred until Phase 5 because islands remain; owner selected islands through Phase 5

## Phase 5. Clean-up

- [ ] **5.0 Proof slice**: isolated Vite IIFE build of `web/main.tsx` is available via `npm run build:vite-proof`; `build.mjs` remains authoritative until 5.1.
- [ ] **5.1** Vite builds the whole page. Legacy `build.mjs` is removed.
  - [x] Canonical `vite-build.mjs` uses Vite for React and assembles the offline page; legacy `build.mjs` is removed.
  - [ ] Replace custom legacy/CSS/asset HTML assembly with a full Vite page pipeline.
- [ ] **5.2** `dist/Studio.html` is no longer in Git (8 MB for every change). Users get it from GitHub Releases, and Docker builds it in its own stage (ask).
