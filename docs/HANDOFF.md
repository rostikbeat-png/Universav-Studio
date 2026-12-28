# Universal Studio 0.18 — technical handoff

Prepared 2026-12-28. This document records the repository state verified for handoff to another agent (Codex). It is not a claim of completed migration work.

## 1. Project goal and current architecture

Universal Studio is a browser DAW with AI CoProducer features. It supports:

- **Offline mode:** a single `dist/Studio.html`, browser IndexedDB/localStorage, no server requirement.
- **Server mode:** Node.js/TypeScript HTTP server, SQLite, optional Docker Compose, account/project sync and AI providers.

The project is migrating incrementally from legacy vanilla-JavaScript globals and `render()`-based HTML to TypeScript, React islands and a typed document/navigation state. The migration rule is to keep the old app working after each piece.

### Main runtime pieces

- Offline bundle assembly: `vite.offline.config.mjs`, `offline/index.html`, `dist/Studio.html`.
- Legacy browser UI/runtime: `src/*.js`, `src/*.css`.
- Browser TypeScript core: `src/core/`.
- React islands and bridge: `web/main.tsx`, `web/bridge.ts`, `web/island.tsx`, `web/islands/`.
- Server TypeScript: `server/*.ts`.
- Server entry/build: `server/main.ts`, `tsconfig.server.json`, `scripts/stage-server.mjs`.
- Docker: `Dockerfile`, `compose.yaml`, `docs/DOCKER.md`.
- Tests: `tests/` and `.agents/skills/verify/scripts/verify.mjs`.

The legacy browser scripts share one global scope and are ordered by the offline Vite config. React islands are mounted by custom elements and communicate with legacy code through `studioBridge`/`web/bridge.ts`. The document store owns active project/revision; temporary `p`/`rev` compatibility aliases remain.

### Current functional areas

- Project home, import/export, save/open/rename/trash/session notes.
- Header, transport, timeline, editor panes, piano roll, drum sequencer.
- Mixer, effects/EQ, audio clips/slicer, reference analysis.
- Sound/library/online catalog.
- Help/export dialogs.
- CoProducer/AI plans and approval workflows.
- MIDI/JSON import/export, WAV stems/render, recording and Web Audio playback.
- Offline IndexedDB/localStorage and hosted SQLite/project sync.

Apple sign-in was intentionally removed and should not be restored without an explicit request.

## 2. Migration work completed

### Safety, CI and Docker

- Project stabilization and expanded CI/browser/unit safety work.
- Dockerfile and Compose setup; loopback Compose port and non-root container were established.
- Migration plan and architecture context added under `ai-context/`.
- React/Vite dependencies and islands infrastructure added.

Relevant commits:

- `b2ad7d1` — stabilize browser tests, expand CI and align version labels.
- `056e031` — document module boundaries, add TypeScript server build checks and harden Docker defaults.

### Server TypeScript

Server files were migrated to TypeScript and a compiled server build policy was added.

Relevant commit:

- `9df7cde` — complete server TypeScript migration and run compiled ESM in Docker and local launchers.

Primary files:

- [server/main.ts](../server/main.ts)
- [server/projects.ts](../server/projects.ts)
- [tsconfig.server.json](../tsconfig.server.json)
- [scripts/stage-server.mjs](../scripts/stage-server.mjs)

### Browser pure logic TypeScript

Pure browser logic was extracted into typed modules.

- [src/core/document-store.ts](../src/core/document-store.ts)
- [src/core/edit-history.ts](../src/core/edit-history.ts)
- [src/core/editor-selection.ts](../src/core/editor-selection.ts)
- [src/core/editor-navigation.ts](../src/core/editor-navigation.ts)
- [src/core/project-time.ts](../src/core/project-time.ts)
- [src/core/midi.ts](../src/core/midi.ts)
- [src/core/project-json.ts](../src/core/project-json.ts)
- [src/core/music-theory.ts](../src/core/music-theory.ts)
- [src/core/composition.ts](../src/core/composition.ts)
- [src/separate-signal.ts](../src/separate-signal.ts)

Relevant commits:

- `dd66eb3` — extract project, composition and audio logic into TypeScript.
- `69f9470` — migrate server validation to TypeScript and extract project timing and stereo separation.
- `83d1d77` — share project, track and note types.

### React migration

The following areas were migrated to React islands in the work represented by commits `6392d08`, `0d8c823`, `9055262`, `a65d72a` and `54c6c04`:

- Help and export dialogs.
- Mixer.
- Reference panel.
- Sound library and online catalog.
- Project home.
- Sign-in/account.
- CoProducer panels.
- Header/transport.
- Editor panes and piano roll.
- Drum sequencer/effects/audio clip UI.
- Timeline.

Key files:

- [web/main.tsx](../web/main.tsx)
- [web/bridge.ts](../web/bridge.ts)
- [web/island.tsx](../web/island.tsx)
- [web/islands/](../web/islands/)
- [src/bridge.js](../src/bridge.js)

Relevant commit `54c6c04` covers arrangement timeline React migration and MIDI/audio clip gesture tests.

### Document state and navigation

`8ead23c` centralized document revisions, edit history and editor selection in TypeScript.

Subsequent current working changes (not contained in snapshot commit `559865b`) further migrated:

- navigation `tab/pane/bar/scope/panelState` into `createEditorNavigation`;
- critical AI/mastering/handoff stale checks to `documentStore`;
- save/creation stamps and producer actions;
- account/session async checks;
- undo/restore and recording/import identity reads;
- MIDI/JSON export paths.

Temporary `p`/`rev` aliases remain for legacy compatibility and identity-critical audio engine paths.

### Phase 5.1 Vite offline build

The legacy `build.mjs`/`vite-build.mjs` has been replaced in the current working tree by a canonical Vite offline pipeline:

- [vite.offline.config.mjs](../vite.offline.config.mjs)
- [offline/index.html](../offline/index.html)
- [dist/Studio.html](../dist/Studio.html)

The Vite config:

- processes offline HTML/CSS;
- bundles React;
- embeds legacy scripts and typed browser modules;
- embeds licenses, pack, fflate, mix-plan and project-worker assets;
- emits one self-contained `dist/Studio.html`;
- invokes the same Vite config through `build.py`.

Docker and GitHub Releases/publication were not changed.

### Snapshot commit

The current requested local snapshot commit is:

- `559865b 0.18: snapshot Vite build migration progress`
- This commit is ahead of `origin/0.18` by one commit.

The Phase 5.1 Vite pipeline and its subsequent documentation edits are not in that commit; they are uncommitted working-tree changes at handoff time.

## 3. Current Git and test state

### Branch/status

- Branch: `0.18`.
- Local status from final repository inspection: `559865b` ahead of `origin/0.18` by one commit.
- Working tree contains modifications, deletions and untracked files, including:
  - Vite/CI/build and documentation changes;
  - `offline/`, `vite.offline.config.mjs`;
  - deletion of `vite-build.mjs`;
  - `vite.proof.config.mjs` deletion;
  - `dist/Studio.html`;
  - migration, bridge and legacy source changes.

Do not assume the working tree is clean. Inspect `git status` before editing or committing.

The Docker and compose files are unchanged in the reported phase-5.1 working diff.

### Verification results

Verified 2026-12-28:

- `node .agents/skills/verify/scripts/verify.mjs`: `RESULT: all 32 checks green`.
- Browser smoke passed.
- Python and Node build parity passed in the verify run.
- `npm run test:unit`: 15/15 test files passed.
- `npm run test:server`: 13/13 passed.
- `npm run test:browser`: passed the complete reported browser suite.
- `npm run test:audio`: 2/2 passed.
- `npm run test:full`: passed, including verify, browser and audio suites.

The repository verifier is a safety subset, not a claim that every test suite ran. The full browser/audio/unit/server runs above were run separately during this migration work.

Docker smoke, real hosted sign-in/provider calls and real sound/VST hardware validation are not fully covered or were not part of the final report run.

## 4. Open tasks and technical debt

### Migration plan 4.12

Not complete. Remaining conceptual work:

- remaining legacy `p`/`rev` compatibility readers;
- audit and phased replacement of full `render()`;
- bridge/render/global-name retirement;
- final typed React state decision.

Current temporary aliases must not be removed merely for appearance: audio identity and legacy global compatibility are not fully migrated.

### Phase 5.2

Not complete and explicitly ask-gated:

- remove `dist/Studio.html` from Git;
- GitHub Releases distribution;
- Docker multi-stage build;
- owner decision required.

### Migration-plan Phase 0/1 gaps

From the current plan:

- Phase 0 `.gitignore`/cross-platform Chrome helper/CI scope/private-data/0.17 text items remain open or ask-gated.
- Phase 1 exposure/config/database/script migration items remain open or ask-gated.
- CI matrix exists, but the plan's 0.5b full-suite/CI scope criterion is not fully represented as a completed plan item.

Known or likely debt:

- fixed browser-test Chrome paths remain in `tests/browser.mjs`, `tests/audio-tools.mjs`, `tests/sound-browser.mjs`;
- temporary islands bridge and `render()` remain;
- `p`/`rev` compatibility aliases remain;
- project worker response is apparently unused in the architecture docs;
- legacy scripts are still sloppy/global and have no import graph;
- full Vite 5.1 pipeline exists, but needs hardening and final build-policy cleanup;
- build/verifier/CI skill scripts may still reference removed old build entry names and require a repository-wide search;
- Phase 5.1 still needs repeated clean-checkout validation and lockfile/build reproducibility review;
- Docker may rely on host-built `dist/Studio.html` unless changed by 5.2 or Docker-specific work;
- real Docker, signed-in OAuth, external AI, VST3/native plugin and physical audio behavior require explicit environment validation.

## 5. Current migration-plan status

### Phase 0 — Safety net

- 0.1 open.
- 0.2a complete.
- 0.2b open/incomplete per plan status.
- 0.3 open.
- 0.4 ask-gated, open.
- 0.5a complete.
- 0.5b open/incomplete.
- 0.6 ask-gated, open.
- 0.7 open.

### Phase 1 — Docker

- 1.1 complete.
- 1.2-1.5 open/incomplete or ask-gated.

### Phase 2 — Server TypeScript

- 2.1 complete.
- 2.2 complete.

### Phase 3 — Pure browser logic TypeScript

- 3.1-3.4 complete.

### Phase 4 — React UI

- 4.0-4.11 complete.
- 4.12 incomplete.

### Phase 5 — Clean-up

- 5.0 complete.
- 5.1 complete according to the checked migration plan status: canonical `vite.offline.config.mjs` emits a self-contained offline page and legacy `vite-build.mjs`/`build.mjs` are removed.
- 5.2 open/ask-gated.

Status wording: "complete" above follows `ai-context/migration-plan.md` and verified Phase 5.1 work, not a claim that every 5.1 engineering concern is exhausted.

## 6. Recommended next work

1. **Commit and inspect Phase 5.1.** Create a reviewed local commit for the Vite pipeline changes after confirming `git diff`, then run clean build/tests.
2. **Repository-wide entry-name audit.** Search for `build.mjs`, `vite-build.mjs`, old build instructions and skill scripts; update only stale references that should change.
3. **Clean-checkout build.** Run `npm ci`, `npm run build`, Python parity and verify from a clean/known state.
4. **Do not retire bridge/render prematurely.** Keep islands through the agreed architecture boundary.
5. **Continue 4.12 p/rev readers.** Prioritize:
   - remaining compatibility imports;
   - undo/redo edge cases;
   - autosave/import/export;
   - audio engine identity;
   - AI/async stale checks.
6. **Audit full `render()` calls.** Produce a phased, component-level replacement plan; timeline/piano roll/render() are high risk and should be specifically reviewed.
7. **Phase 5.2 only after owner decision.** Agree on dist Git-tracking/Releases/Docker strategy.
8. **Close Phase 0/1 gaps only through explicit decisions.** Personal-data history and database migration require owner ask-gates.

### Dependencies

- Node >=24; current development/runtime notes may say Node 24.
- npm and lockfile `package-lock.json`.
- Vite 8, React 19, TypeScript 5.9 dev dependencies.
- Chrome/Chromium for browser and audio suites.
- Python 3.12 for compatibility build/CI.
- Docker for hosted/Docker validation.
- Optional: Ollama/AI providers/VST3 environment.

### Risks

- Removing `p`/`rev` or `render()` too early may break audio identity, focus, scroll, drag/resize or async stale checks.
- Vite HTML injection and script escaping can alter legacy parsing or React code; preserve the single-file/offline CSP constraints.
- Build output must remain byte/self-contained appropriate for server and offline consumers.
- Browser tests include fixed Windows Chrome assumptions; cross-platform CI risk remains.
- Large `dist/Studio.html` makes every build change expensive.
- Docker and dist publication strategies are coupled to 5.2 and must not be guessed.
- Real audio, OAuth and external-provider behavior cannot be certified from mocks/unit/browser suites alone.

## 7. Commands

Run from repository root:

```powershell
git status
git branch --show-current
git log -10 --oneline

npm ci
npm run build
npm run typecheck

python -B build.py
node .agents/skills/verify/scripts/verify.mjs
npm test
npm run test:unit
npm run test:server
npm run test:browser
npm run test:audio
npm run test:full
```

Server:

```powershell
npm start
# or: npm run build:server
# compiled entry: node .server-build/server/main.js 8
```

Offline:

```text
Open dist/Studio.html directly in a browser.
```

Browser smoke:

```powershell
node .agents/skills/verify/scripts/smoke.mjs --eval "p.tracks.map(t=>t.name)"
node .agents/skills/verify/scripts/smoke.mjs --shot studio.png
node .agents/skills/verify/scripts/smoke.mjs --url http://127.0.0.1:8767/
```

Docker remains a separate unchanged workflow:

```powershell
docker compose config --quiet
docker compose up --build --wait --wait-timeout 90
```

Do not run destructive Docker volume/database cleanup.
