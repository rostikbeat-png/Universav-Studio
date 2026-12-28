# Universal Studio 0.18: technical handoff

State of 28 December 2026, after an audit of the code and history. The commit that contains this version of the file is the reference point. Step statuses live in [migration-plan.md](../ai-context/migration-plan.md), the structure of the code in [architecture.md](../ai-context/architecture.md). If this file and the code disagree, trust the code.

## 1. Where the project stands

Browser DAW with an AI CoProducer. The same code gives an offline page (`dist/Studio.html`, IndexedDB) and a server (Node 24, SQLite, optional Docker).

| Area | State |
| --- | --- |
| Server TypeScript (phase 2) | Done. Compiled to ESM by `tsc` |
| Pure browser logic in TypeScript (phase 3) | Done. `src/core/`, `src/separate-signal.ts` |
| React panels (phase 4) | 4.0 to 4.11 done, 4.12 open |
| AI producer (phase A) | A.1, A.4 to A.8 done with fake AI answers. No real model has answered yet: that needs the key of the owner (A.2, A.3) |
| Vite build (5.1) | Done. See the limits below |
| Docker | Works in CI. Loopback port, non-root user |
| Release (5.2, phase 6) | Not started. No tags, no GitHub Releases |

React is a display layer today. State belongs to the typed stores (`document-store`, `edit-history`, `editor-selection`, `editor-navigation`) and to legacy globals.

What is left of the legacy architecture:

- `render()` in `src/desktop.js` rebuilds the page through `innerHTML` after most edits. Only the header and the timeline stay while the panels are the same.
- `src/bridge.js` connects React with the global scope.
- `p` and `rev` are read aliases for the document store. The audio engine compares documents by identity, so do not remove the aliases only for appearance.
- about 8,400 lines in `src/*.js` share one scope. The plugin in `vite.offline.config.mjs` joins them as text and removes `export` with a regular expression. Vite itself bundles only HTML, CSS and React. The step depends on `stripTypeScriptTypes`, an experimental Node function.

Apple sign-in was removed on purpose. Do not restore it without a request.

## 2. What was checked

| Check | Result |
| --- | --- |
| `npm ci` and `npm run build` in a clean clone | Same bytes as the committed `dist/Studio.html`, with LF and with CRLF sources. Before this commit the result depended on the line endings of `offline/index.html`, so CI on Linux would have rejected `e807e29` |
| `npm test` | `RESULT: all 49 checks green` |
| `test:unit`, `test:server`, `test:audio` | 32/32, 17/17, 5/5 |
| `test:browser` | Every block prints PASS |
| `npm audit` | 0 vulnerabilities |
| GitHub Actions, including Docker | Green for `8790494`, all seven jobs. Later commits were not pushed when this file was written |

Local runs used Node 26. CI uses Node 24.

Not checked: Docker on the local computer, real Google sign-in, live AI providers, VST3, sound by ear, Safari and Firefox.

`build.py` calls the same Vite config. The parity check therefore proves that a repeated build is stable, not that two builders agree.

## 3. Known problems

P0: none found.

### P1, before a release

1. **Personal data in public Git history.** The current files are clean, the old commits are not. The owner decides about rewriting history.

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

With 60 tracks an edit is still over 50 ms.

`npm run test:speed` checks the 24-track project. It measures script and layout without painting, so its numbers are lower than in the table. Medians of 11 edits, limit 50 ms:

| Run | Note | Fader | Undo |
| --- | --- | --- | --- |
| Now, 8 separate runs | 24.8 to 25.6 ms | 3.3 to 3.7 ms | 27.7 to 30.6 ms |
| Now, `CPU_SLOWDOWN=2`, 2 runs | 72 and 73 ms, FAIL | 11 ms | 83 ms, FAIL |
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
- A page that was open during that update cannot read projects saved by the new page. Reload it.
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

## 4. Next work

1. Phase A in `ai-context/migration-plan.md`: the key of the owner (A.2), ten real requests (A.3), the conversation (A.9).
2. Continue 4.13 (dialogs that are still HTML strings), next: sharing and VST3. The replacement of `render()` waits for the approval of the order in `ai-context/render-audit.md`.
3. 6.5.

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
npm run test:browser     # needs Chrome, includes test:saving and test:speed
npm run test:saving      # two tabs, conflicts, lost connection
npm run test:speed       # one edit in a large project, needs a quiet computer
npm run test:audio       # needs Chrome, includes recording and mix timing
npm start                # server on http://127.0.0.1:8767/
```

Docker: see [DOCKER.md](DOCKER.md). Never run `docker compose down -v`.
