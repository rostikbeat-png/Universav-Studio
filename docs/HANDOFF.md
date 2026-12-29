# Universal Studio 0.18: technical handoff

State of 29 December 2026. **To continue the work, read section 4 first: it lists local progress and the remaining work.** Step statuses live in [migration-plan.md](../ai-context/migration-plan.md), the structure of the code in [architecture.md](../ai-context/architecture.md). If this file and the code disagree, trust the code.

## 1. Where the project stands

Browser DAW with an AI CoProducer. The same code gives an offline page (`dist/Studio.html`, IndexedDB) and a server (Node 24, SQLite, optional Docker).

| Area | State |
| --- | --- |
| Server TypeScript (phase 2) | Done. Compiled to ESM by `tsc` |
| Pure browser logic in TypeScript (phase 3) | Done. `src/core/`, `src/separate-signal.ts` |
| React panels (phase 4) | 4.0 to 4.11 and 4.13 done, 4.12 open |
| AI producer (phase A) | A.1, A.2, A.4 to A.9a and A.11 done. About twenty real Groq requests worked, nobody has judged the music by ear (A.3). A.9 tested locally with fake providers |
| Vite build (5.1) | Done. See the limits below |
| Docker | Works in CI and on the computer of the owner. Loopback port, non-root user |
| Release (5.2, phase 6) | 6.1 to 6.4a done, 6.5 and 5.2 open. No tags, no GitHub Releases |

React is a display layer today. State belongs to the typed stores (`document-store`, `edit-history`, `editor-selection`, `editor-navigation`) and to legacy globals.

What is left of the legacy architecture:

- `render()` in `src/desktop.js` rebuilds the page through `innerHTML` after most edits. Only the header, the transport, the timeline and the open editor pane stay while the panels are the same. `render('view')` and `render('place')` also leave side panels alone.
- `src/bridge.js` connects React with the global scope.
- `p` and `rev` are read aliases for the document store. The audio engine compares documents by identity, so do not remove the aliases only for appearance.
- about 8,400 lines in `src/*.js` share one scope. The plugin in `vite.offline.config.mjs` joins them as text and removes `export` with a regular expression. Vite itself bundles only HTML, CSS and React. The step depends on `stripTypeScriptTypes`, an experimental Node function.

Apple sign-in was removed on purpose. Do not restore it without a request.

## 2. What was checked

Results for the commit `8bb4f51`, without the unfinished changes of section 4.

| Check | Result |
| --- | --- |
| `npm ci` and `npm run build` in a clean clone | Same bytes as the committed `dist/Studio.html`, with LF and with CRLF sources. Before this commit the result depended on the line endings of `offline/index.html`, so CI on Linux would have rejected `e807e29` |
| `npm test` | `RESULT: all 49 checks green` |
| `test:unit`, `test:server`, `test:audio` | 32/32, 17/17, 5/5 |
| `test:browser` | Every block prints PASS |
| `npm audit` | 0 vulnerabilities |
| GitHub Actions, including Docker | Green for `8790494`. For `9e552d3` six jobs were green and `tests (browser)` failed: after a clip was dragged, a click elsewhere in the next moment was swallowed. Fixed in `9999e39`, not pushed when this was written |

Local runs used Node 26. CI uses Node 24.

Not checked: a real VST3 plug-in, a real microphone, sound by ear, Gemini and OpenRouter, Safari, Firefox and phones.

`build.py` calls the same Vite config. The parity check therefore proves that a repeated build is stable, not that two builders agree.

## 3. Known problems

P0: none found.

### P1, before a release

1. **Personal data in public Git history.** The current files are clean, the old commits are not. The owner decides about rewriting history.
2. **Fixed locally in 6.4a. Work could be lost when a server project was edited while its newer version loaded** (step 6.4a). `open()` in `src/account.js` saves first, then loads, and does not look again whether something was edited in between. It needs one project in two tabs, or a shared one: tab 1 saves version 2, tab 2 still shows version 1 and opens the project from the list.
   - An edit that still waits in `pending` when the loading ends is saved as version 1 plus the edit, but with the number of version 2. The server accepts it and the work of tab 1 is overwritten. The page says "saved".
   - An edit whose sound is still being uploaded gets a conflict. `resolveConflict()` then copies the document on the screen, which is already version 2. The edit is in neither project, although the notice says that both were saved.

   Reproduced in Chrome with two tabs on the pre-fix build. The test in `tests/saving-browser.mjs` delays a real reply and checks the original project and the conflict copy for both a pending note and an upload. Not checked: whether the interface lets the user edit during the loading. `commit()` does not prevent it.

Closed in step 6.4: a server project held at most 32 MiB of base64 audio, about 2 min 20 s of stereo WAV, and every save sent all of it again. Audio now lives beside the project JSON, see "Storage" in [architecture.md](../ai-context/architecture.md). Chrome with a local server on the development computer, 10 minutes of 16-bit stereo WAV (101 MiB) imported through the page:

| Step | Time |
| --- | --- |
| First save, 34 parts of 3 MiB | 3.0 s |
| Save after the next edit, no audio is sent | 4 ms |
| Open in another tab, same bytes | 3.4 s |

The limit of an account did not change: 128 MiB for all projects with their audio, and 128 MiB for the trash. One song of this size fits, two do not. A higher limit (`capacity` in `server/projects.ts`) is a decision of the owner, because it is disk space for every user.

Closed in step 6.3: slow edits in large projects. Time of one edit until the next frame, on the development computer:

| Project | Edit | Before | Now |
| --- | --- | --- | --- |
| 24 tracks, 11,500 notes | note | 294 ms | 32 ms |
| | fader | 113 ms | 4 ms |
| | undo | 342 ms | 38 ms |
| 60 tracks, 59,000 notes | note | 1,690 ms | 69 ms |
| | fader | 899 ms | 16 ms |
| | undo | 1,850 ms | 98 ms |

That was step 6.3. On 29 December 2026 the panels began to stay in the page (4.12), a clip preview is drawn again only when its notes change, and undo copies only the tracks that differ. Medians of `npm run test:speed` after that:

| Project | Note | Fader | Undo |
| --- | --- | --- | --- |
| 24 tracks, 11,500 notes | 15 ms | 3 ms | 14 ms |
| 60 tracks, 59,000 notes | 28 ms | 13 ms, measured once by hand | 27 ms |
| 24 tracks, `CPU_SLOWDOWN=2` | 51 ms, FAIL | 11 ms | 45 ms |
| 60 tracks, `CPU_SLOWDOWN=2` | 97 ms, FAIL | not measured | 92 ms, FAIL |

After an edit with 60 tracks the offline save still keeps the page busy for about 70 ms: IndexedDB reads and writes the whole project. That happens after the redraw and is not in these numbers. The project worker (0.6, **ask**) would be the place to change it.

`npm run test:speed` checks both projects. It measures script and layout without painting, so its numbers are lower than in the table. Medians of 11 edits, limit 50 ms:

| Run | Note | Fader | Undo |
| --- | --- | --- | --- |
| Step 6.3, 8 separate runs | 24.8 to 25.6 ms | 3.3 to 3.7 ms | 27.7 to 30.6 ms |
| Step 6.3, `CPU_SLOWDOWN=2`, 2 runs | 72 and 73 ms, FAIL | 11 ms | 83 ms, FAIL |
| Code before step 6.3 | 233 ms, FAIL | 102 ms, FAIL | 301 ms, FAIL |

The result is stable on a quiet computer and the test notices the old code. The first CI run gave 36.2, 4.7 and 38.4 ms. A CI runner that is much slower will miss the limit. Then compare with this table and make the code faster. Do not raise the limit.

Closed in step 6.2a: new projects have a look-ahead limiter. A tone 12 dB over the ceiling has distortion of about −135 dB instead of −9 dB.

Closed after the first CI run of `bd50e10`: a clip or sample that does not begin with silence could start with a click. The gain was still 1 for the first frame when the start time was rounded, at 188 of 2048 start positions on Windows and Linux. It has nothing to do with the limiter, whose test on Linux found it: Chrome without a sound card decodes files to 44.1 kHz there, so the test file no longer began with zero. `startLevel()` in `src/audio.js` fixes it, `tests/timing-browser.mjs` checks 2048 starts. Old projects lose only these clicks, all other samples are the same.

The recording test repeats a take when its own test microphone was late or the output clock jumped while the recorders started, and prints how many. CI had one take 8 ms off for this reason; one block that is 4 ms late moves a take by up to 5 ms. The limit stays 5 ms, and a program without latency compensation still fails with 25 and 120 ms. A real sound card on an overloaded computer can shift a take in the same way, the browser gives no sign of it. `verify` runs the speed and timing tests alone, after the others.

Closed in step 6.2: takes 144 to 166 ms late, tracks and exports 6 ms late after each compressor, the metronome 6 ms ahead of a compressed track.

Closed in step 6.1: overwriting between two tabs, server saves without a retry, missing request for persistent storage. See "Storage" in [architecture.md](../ai-context/architecture.md).

### P2

- Old projects keep the hard clip as their limiter (no oversampling) until the user switches to the smooth one. A 7 kHz tone gave an alias at 13 kHz, 22.6 dB below the tone.
- A server project that was moved to the trash or is no longer shared cannot be saved from an open tab. The tab shows "Unsaved · export JSON" and keeps the change until it is closed.
- The version before step 6.4 opens a project with stored audio without its sound and refuses to save, rename or copy it. Nothing is lost: the current version reads the audio again (checked on a test database). So copy the database before the first start of a version with 6.4.
- Close all tabs of the studio before that update. A page that stays open takes over a project with stored audio by itself, cannot save it any more, and its JSON export has no audio. The project on the server is unharmed.
- Fixed locally. Duplicate audio parts count once per account in active projects and once separately in the trash. The 128 MiB limits and per-project sizes are unchanged. Tested using copies of a ten-minute WAV and a separate over-limit request.
- Fixed locally. If two undo operations restore different sounds during one save, the browser invalidates each missing part and retries with backoff after one immediate resend. A definite 410 response is not treated as an unanswered write.
- Fixed locally. Idle refresh uses the same one-time retry as opening a project if another tab removes audio mid-download. Local edits still block adoption of a remote version.
- The project worker gets a full copy of the project after offline saves (now only in idle time) and nobody reads the answer (plan step 0.6, owner decides).
- `dist/Studio.html` is 8 MB in every commit that changes it (plan step 5.2, owner decides).

### P3

- A project saved by this version and opened in an older copy of `Studio.html` in the same browser is correct, but undo there can show a wrong step.
- A limiter or compressor on a track that mixes mono and stereo files plays the mono parts up to 3 dB louder, because the panner of the browser treats mono and stereo differently.
- Voice tuning ("Корекція") starts the phase again every 40 ms. The pitch inside each part is right, but a held note gets a slight roughness. Found while the code moved to `src/core/vocal-pitch.ts`, not changed there.
- The saturation of the opt-in `trap-808` sound adds 2.7 ms to its notes (2x oversampling). It is not compensated.
- An edit during recording restarts playback, so the rest of that take is late by the gap.
- **Words inside words.** The rules of the producer match a style inside another word: "зміни мелодію у попередньому такті" contains "поп", "average" contains "rage", so an edit request makes a new song. `parseKey` reads only Latin note names, "до мінор" gives no key.
- After a failed save of sound details the new tags stay visible until a reload.
- Fixed locally. Startup removes stale audio references left by an older server after it emptied the trash. Active projects, recoverable projects and recent uploads are covered by a restart test.
- Unused `impulse`, `ir` and `limiter` in `src/audio.js`.
- Old `tests/sound-chrome-*` folders can stay on disk after interrupted runs. Git ignores them.

### AI producer, not proven yet

- Real requests to Groq (2026-12-28, both GPT-OSS models, about twenty) work for a new track, parts, mix and commands. Nobody has judged the music by ear. Gemini and OpenRouter have not been tried.
- Groq does not hold a model to the schema: it checks the answer afterwards. `server/plan-repair.ts` and `repairActions()` fix small slips, then the strict check runs as before. Actions that cannot be done are dropped and named in the preview.
- Any wish passes, also "in the style of" an artist (the owner's decision). `server/brief.ts` stops only links, addresses and file names. The instructions ask for the style and new notes, but nothing checks that a melody does not resemble a known one.
- "Create track" makes a plan (genre, tempo, key, length, energy), and the built-in generator writes the notes. So two artists of one genre sound close. The model writes notes only in "Write a part".
- The free Groq plan may allow about 8000 tokens a minute. The answer of a part reserves 4096, so a second part within a minute can be refused.
- The model sees one phrase of at most 4 bars. In a longer range the phrase repeats, and later chords are not taken into account.
- One key of the site serves all users: 30 Groq requests a day by default, 8 a day per account. The terms of the free plans for serving other people were not checked. AI stays off when `STUDIO_HTTPS_ORIGIN` is set.
- The song list in "step by step" recognises a part by the kind of the track. After a reload a bass on a plain synth track counts as a melody.

### Real audio device

The tests use a simulated microphone that reports its true delay. Drivers often report a wrong one, and no test can see that. Before a release, check by hand on Windows with built-in sound, a USB interface and Bluetooth headphones:

1. Put a click on every beat, hold the microphone at the speaker (or connect output to input with a cable) and record four bars.
2. Render the take and compare the clicks with the grid. Repeat five times: the offset should be the same each time and within 5 ms.
3. A constant offset means that the device reports a wrong delay. It then needs a calibration setting, which does not exist yet.
4. Repeat with a compressor on a track, with a 44.1 kHz device, and in Firefox and Safari. Safari records AAC, and its encoder delay is not compensated.
5. Listen to a loud mix with both limiters (Effects, Master, "Compare A/B"). Pumping of the smooth one must be judged by ear.

## 4. Continue here

### Progress on 29 December 2026

Task 1 passed the standalone browser suite including offline sharing and the second-tab notice in both languages, type checking, saving tests and the 49-check verifier. The timeout did not recur. No change to unload confirmation was needed.

Task 2 and its four follow-ups are complete locally. The account limit remains 128 MiB.

Task 3 (A.9) is complete locally. Commands, mix and parts share up to four turns. If any proposed turn comes from another service, sending the history requires an extra opt-in for this request. Without it only the current request and its selected place go along with the usual project data. The history is never saved in the project. See [GROQ-SETUP.md](GROQ-SETUP.md).

Task 4 has started. Limiter comparison and mastering are now React dialogs. Audio layers are complete. The producer panel and its head are React too, step 4.13 is complete. Manual JSON exchange for assistant plans has been removed. Ordinary project files, AI model selection and saving stay unchanged. Keep running just one heavy command at a time. The notes about branches and the original failures below describe the initial handoff.

### What is where (initial handoff)

Branch `0.18`, pull request #1. GitHub has `8790494`. `8bb4f51` (step 6.4) exists only on the computer of the owner, and two pieces of unfinished work are not in any commit:

| Folder | What | State |
| --- | --- | --- |
| The main folder: the changed files that `git status` shows, and the new `tests/account-dialogs.mjs`, `web/LanguageButton.tsx`, `web/SoundArt.tsx`, `web/islands/AccountDialogs.tsx` | Five windows of step 4.13 | Written, the main browser test has not passed yet. Task 1 |
| `.claude/worktrees/agent-abfebe4e7bc0f3d84`, branch `worktree-agent-abfebe4e7bc0f3d84`, based on `8790494` | The conversation with the AI producer, step A.9 | Written, one check fails, several suites were not run. Task 3 |

Never run `git clean`, `git reset --hard`, `git checkout .` or `git stash` here: there is no other copy of this work. Do not commit the folder `.claude/`. The other three folders in it hold no changes.

### Tasks, in this order

One task or sub-item = one local commit after its checks.

**Task 1. Finish five windows of step 4.13.** Sharing, VST3, the notice about a second tab, the sign-in page and the paid report are React now: `web/islands/AccountDialogs.tsx`, `web/islands/SignIn.tsx`, actions in `src/bridge.js`, texts in `src/english.js`. The new `tests/account-dialogs.mjs` runs inside `tests/browser.mjs`.

- Proven: with the page of `8bb4f51` the whole `tests/browser.mjs` passes. With the new page the type check passes, and so do the sign-in page, sharing, VST3 and the paid report in both languages.
- Not proven: the only run that got further stopped with `timeout Runtime.evaluate` after the second line "PASS React guide in both languages". Everything after it has not run on the new page, also sharing without a server and the notice about a second tab.

1. Repeat `npm run build && node tests/browser.mjs` alone. It takes about 80 seconds. The run that stopped had low priority and shared the computer with another test.
2. If it stops again: the likely cause, read in the code and not proven, is the reload in `checkOffline()` in `tests/studio08.mjs`. The page asks for a confirmation while an offline save is running (`beforeunload` in `src/io.js`), the test never answers, so Chrome stays silent. The event `Page.javascriptDialogOpening` proves it. Then let the test wait for `offlineWrites.size===0` before the reload. The question of the page stays.
3. Run `npm run typecheck`, `npm run test:saving` and `npm test`. Tick "Sharing, VST3" and "Save conflict notice, sign-in frame, paid arrangement dialog" in the plan.

**Task 2. No lost edits during loading (step 6.4a).** The problem is no. 2 under P1 in section 3. First write a test with two tabs in `tests/saving-browser.mjs`: tab 1 saves version 2, tab 2 opens the project from the list with a delayed answer and edits it meanwhile, once with a note and once with a new sound. It must fail today. Then change `open()` in `src/account.js`. This order kept all work in a trial copy:

```js
let loaded;
do { await flush(); loaded = await load(id); } while (pending.size || writing);
```

After that the three smaller problems of step 6.4 under P2 and the one under P3 (leftover audio), each with its own test.

**Task 3. Finish the conversation (step A.9).** The requests `actions`, `mix` and `parts` accept an optional `context`: up to four earlier requests with their outcomes, and the chosen place (track, section, bar, clip, loop). New files: `server/talk-protocol.ts` checks it, `src/core/producer-talk.ts` decides what is sent and what the next steps are, `src/producer-talk.js` keeps the memory in the page and never saves it, `web/islands/ProducerTalk.tsx` shows it. Buttons with the next step only fill in the form, they never send.

Verified on the combined code. The browser test checks English across all three forms, without excluding the applied status. It also checks the opt-in, the actual request and approval payloads and the reset of consent. The two-account API test now checks all three routes before billing or provider dispatch. The unit, server, parts and main browser suites and the verifier passed. Inspected screenshots at 1440 and 390 pixels. No real service was called.

Keep select(), prepare() and engineView() in src/coproducer.js independent of producerTalk for tests/engine-groups.mjs. The 6500-character limit remains an estimate.

**Task 4. The rest of step 4.13.** Follow the checklist in the migration plan. Follow `.agents/skills/migrate-ui-to-react/SKILL.md`: the test comes first and passes on the old code, then the same test passes on the new one. Texts go word for word to `tr()` and `src/english.js`. If a Ukrainian text already has another English one there, keep the pair where it is.

- Limiter comparison is complete in `web/islands/LimiterCompare.tsx`. Mastering is complete in `web/islands/Mastering.tsx`. The component sends five numeric parameters for refinement and application. Rendering, metrics, playback and project checks stay in `src/mastering.js`. Reopening the dialog ignores the previous queued close. Tests: `tests/limiter-browser.mjs`, `tests/mastering-browser.mjs`.
- `web/islands/AudioLayers.tsx` controls the three actions and progress. `src/separate.js` checks the open dialog, document, revision, track and clip before publishing a result. `tests/audio-layers-browser.mjs` checks the stereo double, four tracks, ZIP export, undo and cancellation.
- The right column is complete: `web/islands/ProducerPanel.tsx` (head, tools, place, model list, one of four parts) and `web/islands/LocalProducer.tsx` (rules without a model). `tests/producer-panel-browser.mjs` passed on the old and the new page. Positions, colors, fonts and texts were equal in 34 states at 1440 and 390 pixels.

**Task 5. The model writes a whole beat. Done on 29 December 2026 with fake providers** (step A.9a in the plan). `POST /api/beat` takes the approved plan, one of three steps and the parts written before. It reads and saves no project, so it has no approval token: the browser keeps the beat in memory and saves a new project only when the user decides. A phrase has four bars, one for the calm sections and one for the drop or chorus. Limits: the site allows 8 credits a day, so two beats a day; a closed tab loses a beat that was not saved. Open: real requests to Groq and the judgement of the owner by ear. If two artists still sound close, change `beatInstructions` in `server/beat-protocol.ts` first.

**Task 5 went on the same day** (steps A.9b, A.9c and A.9d): the model writes a bar that leads to the next section, chooses named sounds of the studio library for every part, and gets a few sentences of Wikipedia about the artist. Checked with fake providers, the lookup also by hand on real articles. Not checked: a real beat of a model by ear. Known: some recordings in `src/pack.json` have a note that is an octave or more off (for example `v415`, `v416`, `v492`), beats do not use them, old projects do, so they were left as they are.

### Only with a clear yes of the owner

- Every push.
- An update of the studio in Docker on the computer of the owner. It runs `a6673e2` and holds real projects: copy its database first and close all its tabs.
- A higher limit than 128 MiB for an account (`capacity` in `server/projects.ts`).
- Every step marked **ask** in the plan: Git history (0.4), the project worker (0.6), the database and the old scripts (1.4, 1.5), `dist/Studio.html` (5.2), opening the site (A.12), the subscription (A.13).
- Deleting the 52 old folders `tests/sound-chrome-*` (252 MB, ignored by Git).

The owner also tries the AI in the page and judges the music by ear (A.3).

### The computer

The owner uses it at the same time. Run one heavy command at a time and stop at once when asked. `npm test` takes about two minutes. `test:speed`, `timing-browser` and `limiter-browser` measure time and need a quiet computer. Some files of the working copy have CRLF, keep the line endings as they are.

## 5. Rules that are easy to break

- Both languages stay. On 29 December the owner asked whether the Ukrainian interface slows the page down. It does not: the dictionary is 72 KB of 8.4 MB.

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
npm run test:browser     # needs Chrome, includes test:saving and test:speed
npm run test:saving      # two tabs, conflicts, lost connection
npm run test:speed       # one edit in a large project, needs a quiet computer
npm run test:audio       # needs Chrome, includes recording and mix timing
npm start                # server on http://127.0.0.1:8767/
```

Docker: see [DOCKER.md](DOCKER.md). Never run `docker compose down -v`.
