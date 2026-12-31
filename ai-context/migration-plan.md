# Migration plan

Updated for version 0.18 (31 December 2026). Unfinished work and the order of the next tasks: section 4 of `docs/HANDOFF.md`.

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

## Phase R. A studio like Veena (owner, 31 December 2026)

The owner wants the studio to be as close as possible to https://daw.veena.studio/ in layout, workflow and abilities, with our own name, code, icons, texts and sounds. The audio engine, the Node server and SQLite stay. Rules of the look: `ai-context/design.md`.

- [x] **R.1 One palette**, black and blue, in `src/tokens.css`.
- [x] **R.2 The studio page**: rail, sound library, timeline, one lower editor (piano roll or beat, mixer, effects, lyrics), producer on the right, phone layout.
- [x] **R.3 English interface only.** Ukrainian is off, not deleted.
- [x] **R.4 Producer as a chat** over `/api/assistant`: options to listen to, apply or skip, a report, history kept with the project. Check: `tests/chat-browser.mjs`, `tests/assistant-api.mjs`.
- [x] **R.5 Start page, projects, templates, sharing roles, account, export with progress, help.**
- [x] **R.6 Sound**: more effects, automation curves, crossfades. Old projects build the same audio graph as before.
- [x] **R.7 Playing by hand**: letter keys, Web MIDI, recording of notes, count-in, tap tempo. Check: `tests/play-browser.mjs`.
- [x] **R.8 Mix & Master**: roles of the parts, automatic mix, master that matches a genre or a reference. Check: `tests/mix-browser.mjs`.
- [ ] **R.9 The owner tries it**: the chat with a real model, beats and mixes by ear, a MIDI keyboard, a microphone.
- [ ] **R.10 MP3 export (ask).** It needs an encoder as a new dependency.
- [ ] **R.11 More free credits a day (ask).** `STUDIO_FREE_DAILY_CREDITS` is 8, a whole beat costs 4.

## Phase A. AI producer (first, owner's choice of 28 December 2026)

The owner wants a separate AI as the producer, connected through an API: Groq first, other models later. It must be able to do everything the producer of Veena can do by its public help pages (`docs/ROADMAP-VEENA.md`): the same abilities, our own interface, code and sounds. The rules in `producer.js` stay as the offline mode. Skill: `edit-server`. The other open steps wait.

Rules for every step: a plan or options first, nothing changes before the owner chooses, one undo, locked tracks stay as they are, no automatic paid model, and the consent text says exactly what leaves the computer.

- [x] **A.1 One list of AI services.** Engines and models are written down in several places (`server/free-providers.ts`, `server/ai.ts`, `src/coproducer.js`), and the table `free_daily_dispatch` refuses a new engine. One shared list, a new table without the fixed names, the limits of the day stay counted.
  Check: a test adds an engine with one entry and it appears in the interface, with its own key, limit and consent.
- [x] **A.2 Connect Groq (owner).** Done on 2026-12-28, the studio answers in Docker. A guide for the key, `.env`, the free plan and Google sign-in in Docker. The owner enters the key, nobody else reads it. Overlaps with 1.3. The guide is ready: `docs/GROQ-SETUP.md`.
  Check: the owner sees Groq as available.
- [ ] **A.3 Real requests.** About twenty were sent on 2026-12-28 from inside the container, for all four tasks and both GPT-OSS models. They showed and fixed: Groq refused the schema of commands, a small slip cost the whole answer, the model did not know which track is the bass, words like "in the style of" were refused. Open: the owner tries them in the page and judges the music by ear.
  Check: a table of what was asked, planned and accepted.
- [x] **A.4 AI reads and writes notes.** It gets the notes of the chosen bars and proposes three options of a part (drums, bass, chords, melody, atmosphere, percussion). Listen to each with the rest of the song, choose one, one undo. It can also rewrite notes that are there. Separate consent, because notes go to the provider. Without AI the built-in generator makes the three options. Done with fake answers, the real model waits for A.3.
- [x] **A.5 Song step by step.** Plan of sections, then parts in order: drums, bass, chords, melody. The next part is written for the one that was chosen.
- [x] **A.6 Arrangement and sound by words.** Move, duplicate, remove, resize and rename sections, drop a part out for some bars, change instrument or drum kit, name of the project, fades.
- [x] **A.7 Sounds and audio.** Find sounds by description with cards to listen to; measure loudness, spectrum, tempo and key; stems, audio to MIDI and another instrument from the same panel.
- [x] **A.8 Report.** After every request: what was done and what was not, from the project itself and not from the words of the model.
- [x] **A.9 Conversation.** Several requests in a row with context, bars or a clip chosen as the target, the next step offered as a button. Sharing history across services requires a separate opt-in for each request.
- [x] **A.9a The model writes a whole beat (owner, 29 December 2026).** After the plan the user chooses who writes the notes: the model or the studio rules. The model writes six parts in three requests, one after another (drums with percussion, bass with chords, melody with atmosphere), 3 credits after 1 for the plan. Each request has the plan and what the model wrote before, and no data of a project. The consent is separate and names all requests. The user hears the beat, can have a pair written again (1 credit) or leave the rest to the rules, and then saves it as a new project. Free models of the internet only. Done with fake answers, the real model waits for A.3.
  Check: `tests/beat.mjs`, `tests/beat-api.mjs`, `tests/beat-browser.mjs`.
- [x] **A.9b The model chooses the sounds of the beat (owner, 29 December 2026).** Every part of the answer has a `tone`: a name from the list of `src/core/beat-sounds.ts` and five numbers. No more requests than before. The parts that the studio rules write get the usual sound of the genre. Only new beats change, saved projects keep their sound.
  Check: `tests/beat.mjs`, `tests/beat-api.mjs`, `tests/beat-browser.mjs`. By ear: the owner.
- [x] **A.9c Facts about the artist from the internet (owner, 29 December 2026).** The plan names an article of the English Wikipedia, the user sees the name and can change or clear it. `POST /api/reference` reads the article once, picks at most 700 characters about the sound and the three requests carry them as untrusted `facts`. No credit. Without an answer the beat goes on. The search of Groq was not used: it does not work together with structured outputs.
  Check: `tests/reference.mjs`, `tests/beat-api.mjs`, `tests/beat-browser.mjs`. Not done: articles in other languages.
- [x] **A.9d A bar that leads on (29 December 2026).** Every part of the answer has a `fill`: one bar for the end of every section and of every eight bars, or silence. No more requests than before.
  Check: `tests/beat.mjs`, `tests/beat-api.mjs`, `tests/beat-browser.mjs`.
- [x] **A.9e A bridge that differs (29 December 2026).** The model says with one word how the verse of an instrument changes in the bridge: sparse, half-time drums, an octave up or down. Notes of its own would risk the limit of 4096 tokens.
  Check: `tests/beat.mjs`.
- [ ] **A.10 More models.** Gemini and OpenRouter need only keys of the site. GPT is paid. Claude and others are new entries.
- [x] **A.11 Every user chooses the AI (owner, 28 December 2026).** The site holds the keys. A signed-in user never enters a key and only chooses a model from the list, as in Veena. All models are free for now; each has a level, `free` or `pro`, and the server checks it, not only the interface.
  Check: a second account sees the same free models, has its own limit, and cannot call a model above its level.
- [ ] **A.12 Open the site to users (ask).** AI is switched off on purpose when `STUDIO_HTTPS_ORIGIN` is set, until a hosting review. Needs: that review, one shared limit for all users, a check of the terms and limits of the free plans when one key serves many people, a privacy text.
- [ ] **A.13 Subscription with stronger models (later, ask).** Payments, a level per account, a budget per user and for the whole site.

## Phase 0. Safety net

- [x] **0.1 `.gitignore`** with these lines: `node_modules/`, `.env`, `.env.*`, `!.env.example`, `*.sqlite*`, `.vst-env/`, `.DS_Store`, `tests/local-*/`, `tests/chrome-*/`, `tests/audio-chrome-*/`.
  Check: `git status` is clean after running tests.
- [x] **0.2a `package.json`** exists since 0.18.
- [x] **0.2b `npm test`** runs the verifier. Its scope is described in the `verify` skill, the other suites are separate npm scripts and CI jobs. `engines` and `.nvmrc` ask for Node 24.
  Check: `npm test` is green.
- [x] **0.3 Browser tests on every system**: the three browser suites find Chrome through `tests/chrome.mjs`, and `tests/browser.mjs` closes all connections of its test servers. Checked on Windows and on Linux in CI, not on Mac.
  Check: all three files print `PASS` and exit 0.
- [ ] **0.4 Personal data**
  - [x] `legacy/Start-Google-Free.ps1` takes the email and the Google project id from the environment. A scan of all commits found no keys, tokens or databases.
  - [ ] **ask** Both values are still in Git history and the repository is public. The owner decides about rewriting history. Commit author addresses are public too.
- [x] **0.5a CI** exists since 0.18: `.github/workflows/ci.yml`.
- [x] **0.5b CI runs every suite**: build, verify, unit, server, browser, audio and Docker are separate jobs.
  Check: the CI log contains `RESULT: all`.
- [ ] **0.6 Project worker (ask)**: `src/project-worker.js` gets a full copy of the project and its history on every offline save, but nobody reads its answer. It costs time and gives nothing yet. The owner decides: use the answer or remove the worker.
- [x] **0.7 Version text**: no `0.17` is left in titles, the start message or tests.
- [x] **0.8 Line endings**: `.gitattributes` keeps LF, and the build gives the same `dist/Studio.html` from LF and CRLF sources. `.cmd` and `.ps1` stay CRLF.

## Phase 1. Docker (skill `dockerize`)

- [x] **1.1** Dockerfile, compose.yaml, health check, `docs/DOCKER.md` exist since 0.18.
- [x] **1.2** The gaps from step 1 of the skill are closed in the code. Default Docker exposure stays loopback; LAN/public exposure is an explicit opt-in with origin/TLS review. The ownership change of an existing volume belongs to 1.4.
- [x] **1.3** The owner moves keys to `.env` and signs in with Google. On 28 December 2026 the owner's requests reached the AI, which works only after a Google sign-in.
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
- [x] **3.5** Clips and sections from `desk.js` and `editor.js` (`core/clip-regions.ts`), reference and voice analysis from `analysis.js` (`core/reference-analysis.ts`, `core/vocal-pitch.ts`).
  Check: `tests/clip-regions.mjs`, `tests/voice-analysis.mjs`. The old and the new code gave the same result for 20,000 random songs and 60 signals.
- [x] **3.6** Time stretch (`core/time-stretch.ts`), request parsing and rule edits (`core/producer-plan.ts`), text commands and note edits (`core/project-commands.ts`). Mixer, instrument and drum commands stay in `producer-actions.js`: they need the sound bank and the effect names.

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
- [x] **4.12** State from `io.js` moves to a typed store. Remove `render()`, `bridge.js` and the last global names.
  - [x] Typed undo/redo history, indexed restore, offline snapshots and shared edit publication
  - [x] Typed document, revision and active session lifecycle, including approved AI replacements
  - [x] Track, clip and note selection with bounds checks after restore
  - [x] Typed navigation state for tab, pane, bar, scope and panelState, accessed directly through editorNavigation
  - [x] Replaced the remaining document and revision aliases
    - [x] Critical document stamps and staleness checks in audio analysis, CoProducer and mastering
    - [x] Offline save and creation stamps, producer actions, account revision checks and async session/VST/import checks
    - [x] Session project identity, rename/trash, journal and export reads
    - [x] Undo/restore, recording/import and hosted account identity reads use the document store where compatibility aliases are not required
    - [x] Export actions and keyboard project export use the document store; imports and the live audio engine use the same document reference
    - [x] The alias `rev` is gone, everything reads `documentStore.revision`
    - [x] All application readers use documentStore.project. The test driver alone exposes the old shorthand.
  - [x] Replace full redraws and retire the temporary bridge
    - [x] `src/workspace.js` updates the project, selection or viewport separately. The shell remounts on structural changes.
    - [x] Typed selector subscriptions for in-place document snapshots and narrow non-audio islands
    - [x] Small React panels, including project-home filters/cards/history, use narrow view store subscriptions
    - [x] Audit of all callers of render(): `ai-context/render-audit.md`
    - [x] Phased replacement of full render(). The owner approved the order on 29 December 2026, details in `ai-context/render-audit.md`
      - [x] The transport stays in the page after an edit
      - [x] The lower editor stays in the page after an edit (`showPane` in `roll.js`; the audio pane is always new)
      - [x] Zoom, clip tools and picked notes leave both side panels alone; track, bar and cycle keep the sound list (`refreshViewport()`, `refreshSelection()`)
      - [x] An edit keeps the sound browser, its filter and its scroll position (`soundStock` in `desk.js`)
      - [x] The producer panel is still created anew by `drawProducer()`, and this stays: a consent is never kept for another request, and the redraw takes 2 ms in a project with 60 tracks (measured on 29 December 2026)
    - [x] React imports the view store and eight groups of actions without a global bridge.
- [x] **4.13** Panels and dialogs that are still HTML strings. One line = one step.
  - [x] Track options, new track, song structure
  - [x] Fragment, loop range, project notes
  - [x] Session history, trash, sound details, text brief
  - [x] Sharing, VST3
  - [x] Limiter comparison
  - [x] Mastering
  - [x] Audio layers. `tests/audio-layers-browser.mjs` covers the three actions, undo and cancellation.
  - [x] Local producer panel and the panel head: `web/islands/ProducerPanel.tsx` and `LocalProducer.tsx`. `tests/producer-panel-browser.mjs` passed on the page before and after. Replaced later by the chat, `web/islands/ProducerChat.tsx` and `tests/chat-browser.mjs`.
  - [x] Save conflict notice, sign-in frame, paid arrangement dialog
  Check: the test runs on the page before and after the change with the same result, see `tests/dialogs-browser.mjs`.

## Phase 5. Clean-up

- [x] **5.0 Proof slice**: isolated Vite IIFE React build was validated before the canonical offline Vite pipeline.
- [x] **5.1** Vite builds the whole page. Legacy `build.mjs` is removed.
  - [x] `vite.offline.config.mjs` uses Vite for HTML/CSS/React and emits the self-contained offline page.
  - [x] Vite resolves the first core import through `src/offline-core.ts` (project timing and clip regions). The built session tests section identity and copying notes to the project end.
  - [x] Vite bundles the browser TypeScript sources and the shared mix plan. No stripping types or deleting imports in the build.
  - [x] All application scripts, UI components and the ZIP codec now build together from src/main.js. The worker is an isolated entry.
- [ ] **5.2** `dist/Studio.html` is no longer in Git (8 MB for every change). Users get it from GitHub Releases, and Docker builds it in its own stage (ask).

## Phase 6. Stable release

Order from the audit of 28 December 2026. 6.1 and 6.2 protect user work, so they come before the rest of 4.12. Measurements are in `docs/HANDOFF.md`.

- [x] **6.1 Safe saving**: two offline tabs cannot overwrite each other, a failed server save retries by itself, the offline page asks for persistent storage.
  Check: `npm run test:saving` covers two tabs, a lost connection and a version conflict.
- [x] **6.2 Recording and mix timing**: latency compensation for takes, delay compensation for the compressor, the ceiling of the limiter is tested.
  Check: `tests/timing-browser.mjs` in `npm run test:audio`. A recorded test pulse lands within 5 ms of the grid. A real audio device is checked by hand, see "Real audio device" in `docs/HANDOFF.md`.
- [x] **6.2a Smooth limiter**: look-ahead limiter for new projects, the hard clip stays in old ones until the user switches in the A/B dialog.
  Check: `tests/limiter-browser.mjs` in `npm run test:audio`: ceiling, distortion, dynamics, timing, old files, A/B. It limits sample peaks. Do not call it true-peak.
- [x] **6.2b Audio and transport display**. The engine gets its inputs from `src/main.js`. Playback uses the audio clock while the UI updates once per available frame. Stop clears pending paints.
  Check with `tests/audio-transport.mjs`, `tests/editor-browser.mjs` and `npm run test:audio`.
- [x] **6.2c Live note scheduling**. Read nearby note positions on normal ticks. Keep the full scan on seek and loop restart for sustaining notes. Share kick times and section boundaries across strips.
  Check with `tests/schedule-index.mjs` and `tests/editor-browser.mjs` for source order, swing, sidechain timing and moving notes during playback.
- [x] **6.3 Speed**: the timeline is updated in place, undo and offline saves share unchanged tracks.
  Check: `npm run test:speed` (part of `test:browser`): one edit takes under 50 ms with 24 tracks and 11,500 notes. The first CI run (28 December 2026) passed with 36.2, 4.7 and 38.4 ms. Eight local runs gave the same medians within 3 ms, twice slower hardware misses the limit (numbers in `docs/HANDOFF.md`). Since 29 December 2026 the test also covers 60 tracks and 59,000 notes. Do not raise the limit. See 4.12 for panel updates.
- [x] **6.3a Import without `rack`**: a missing `rack` takes the defaults of the studio, as a file without `master` always did: the hard limiter for the master, no effects for a track. A damaged list is refused with the name of the track.
  Check: `tests/session.mjs` covers missing, `null` and damaged `rack` for the master and for a track. Old files give the same project as before.
- [x] **6.4 Audio storage on the server** outside the project JSON. Parts of 3 MiB in the tables `audio` and `audio_use`, only new sounds are sent. Old projects move with their next save, nothing is converted at the start.
  Check: `tests/audio-storage.mjs` (10 minutes of WAV, rights, trash, sharing, a database from before this step) and `npm run test:saving` (lost connection, undo, conflict, old project in Chrome). The databases of the tests are synthetic. The owner has not updated the real studio yet: copy its database first.
- [x] **6.4a No lost edits during loading**: `open()` saves changes made while loading, then checks again before installing the reply. A conflict keeps each edit in a separate project.
  Check: a test with two tabs in `npm run test:saving` that fails on the code before the change.
- [ ] **6.5 Release**: 5.2, tags, and a manual check of sound, Google sign-in and one AI provider on a clean computer.
