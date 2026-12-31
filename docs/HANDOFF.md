# Universal Studio 0.18: technical handoff

State of 31 December 2026. **To continue the work, read section 4 first.** Step statuses live in [migration-plan.md](../ai-context/migration-plan.md), the structure of the code in [architecture.md](../ai-context/architecture.md). If this file and the code disagree, trust the code.

## 1. Where the project stands

**New direction since 31 December 2026:** the studio follows Veena in layout and workflow, see phase R in the plan. The work is on the branch `redesign`, nothing of it is pushed. `npm test` on 31 December 2026: `RESULT: all 73 checks green`. The numbers in section 2 are older and belong to `e4a332a`.

Known limits of the new parts:
- The master of a song of 24 bars took 36 s. It adds 8 dB at most, so a quiet mix can miss its target; the window says so.
- There is one reverb: room, plate and hall change only its amount.
- A sidechain effect without a source does nothing. A copied or restored project comes without its chat.
- Only the owner of a project can send requests to the AI in it.
- In a git worktree without its own `node_modules`, `verify.mjs` stops at the build. Run it from the main folder.

Browser DAW with an AI CoProducer. The same code gives an offline page (`dist/Studio.html`, IndexedDB) and a server (Node 24, SQLite, optional Docker).

| Area | State |
| --- | --- |
| Server TypeScript (phase 2) | Done. Compiled to ESM by `tsc` |
| Pure browser logic in TypeScript (phase 3) | Done. `src/core/`, `src/separate-signal.ts` |
| React panels (phase 4) | 4.0 through 4.13 done, including the module and workspace migration |
| AI producer (phase A) | A.1, A.2, A.4 to A.9e and A.11 done. About twenty real Groq requests worked before the whole beat existed. The owner tried a beat: two artists differ, the model seems weak. A.3 stays open |
| Vite build (5.1) | Done. Private bundle with a separate project worker |
| Docker | Works in CI and on the computer of the owner. Loopback port, non-root user |
| Release (5.2, phase 6) | 6.1 to 6.4a done, 6.5 and 5.2 open. No tags, no GitHub Releases |

The application starts in `src/main.js`. React imports the view store and eight groups of actions through `web/studio.ts`. Studio modules import `src/state.js` directly. The old global document, navigation aliases and `window.studioBridge` are gone. The audio scheduler still depends on document identity. Step 6.2b supplies the live document through a getter in `src/main.js`. Keep the audio clock independent of animation frames. The mixer still measures levels and reads the active audio graph.

Apple sign-in was removed on purpose. Do not restore it without a request.

## 2. What was checked

Results for the code of `e4a332a`.

| Check | Result |
| --- | --- |
| `npm test` | `RESULT: all 59 checks green` |
| `test:unit`, `npm run typecheck` | 34/34, no errors |
| `tests/browser.mjs` | Every block prints PASS when it runs alone. Under load it stopped once, see task 1 in section 4 |
| `tests/sound-finder-browser.mjs` | PASS |
| `test:server` | 20/20 for `d2990f8`. The server has not changed since |
| GitHub Actions, including Docker | Green for `d2990f8`. `e4a332a` has not been pushed |

Local runs used Node 26. CI uses Node 24.

Not checked: a real VST3 plug-in, a real microphone, sound by ear, Gemini and OpenRouter, Safari, Firefox and phones.

`build.py` calls the same Vite config. The parity check therefore proves that a repeated build is stable, not that two builders agree.

## 3. Known problems

P0: none found.

### P1, before a release

1. **Personal data in public Git history.** The current files are clean, the old commits are not. The owner decides about rewriting history.
2. **Fixed in 6.4a. Work could be lost when a server project was edited while its newer version loaded** (step 6.4a). `open()` in `src/account.js` saves first, then loads, and does not look again whether something was edited in between. It needs one project in two tabs, or a shared one: tab 1 saves version 2, tab 2 still shows version 1 and opens the project from the list.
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

After an edit with 60 tracks the offline save still keeps the page busy for about 70 ms: IndexedDB reads and writes the whole project. That happens after the redraw and is not in these numbers. The project worker (0.6), which got one more copy at each save, was removed after these numbers.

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
- Fixed. Duplicate audio parts count once per account in active projects and once separately in the trash. The 128 MiB limits and per-project sizes are unchanged. Tested using copies of a ten-minute WAV and a separate over-limit request.
- Fixed. If two undo operations restore different sounds during one save, the browser invalidates each missing part and retries with backoff after one immediate resend. A definite 410 response is not treated as an unanswered write.
- Fixed. Idle refresh uses the same one-time retry as opening a project if another tab removes audio mid-download. Local edits still block adoption of a remote version.
- The project worker gets a full copy of the project after offline saves (now only in idle time) and nobody reads the answer (plan step 0.6, owner decides).
- `dist/Studio.html` is 8 MB in every commit that changes it (plan step 5.2, owner decides).

### P3

- A project saved by this version and opened in an older copy of `Studio.html` in the same browser is correct, but undo there can show a wrong step.
- A limiter or compressor on a track that mixes mono and stereo files plays the mono parts up to 3 dB louder, because the panner of the browser treats mono and stereo differently.
- Voice tuning ("Корекція") starts the phase again every 40 ms. The pitch inside each part is right, but a held note gets a slight roughness. Found while the code moved to `src/core/vocal-pitch.ts`, not changed there.
- The saturation of the opt-in `trap-808` sound adds 2.7 ms to its notes (2x oversampling). It is not compensated.
- An edit during recording restarts playback, so the rest of that take is late by the gap.
- `parseKey` reads only Latin note names, "до мінор" gives no key.
- After a failed save of sound details the new tags stay visible until a reload.
- Fixed. Startup removes stale audio references left by an older server after it emptied the trash. Active projects, recoverable projects and recent uploads are covered by a restart test.
- Unused `impulse`, `ir` and `limiter` in `src/audio.js`.
- Old `tests/sound-chrome-*` folders can stay on disk after interrupted runs. Git ignores them.

### AI producer, not proven yet

- The chat (`/api/assistant`) was tried on 31 December 2026 with both real Groq models, about thirty wishes in a real browser. A question, settings, an effect, new drums or bass, a sadder melody, "like Travis Scott" and a new beat go the right way now. The small model still picks a wrong genre at times (drill for Drake). Nobody has judged the notes by ear.
- Groq gets the actions as a list in the rules and only an outline as the schema (`assistantOutline`), about 2500 tokens instead of 3600. Other services get the full schema. `answerEnding()` adds a hint for wishes that small models misread.
- Real requests to Groq (2026-12-28, both GPT-OSS models, about twenty) work for a new track, parts, mix and commands. Nobody has judged the music by ear. Gemini and OpenRouter have not been tried.
- Groq does not hold a model to the schema: it checks the answer afterwards. `server/plan-repair.ts` and `repairActions()` fix small slips, then the strict check runs as before. Actions that cannot be done are dropped and named in the preview.
- Any wish passes, also "in the style of" an artist (the owner's decision). `server/brief.ts` stops only links, addresses and file names. The instructions ask for the style and new notes, but nothing checks that a melody does not resemble a known one.
- After the plan of "Create track" the user chooses who writes the notes: the model (steps A.9a to A.9e) or the built-in generator. With the generator two artists of one genre sound close.
- The free Groq plan allows 8000 tokens a minute for a model and has a limit of the day too. A refused request (429) costs no credit and no daily count. The server passes `retry` seconds (from `Retry-After`, at most 90, or from its own limit of six requests a minute), and the chat and the beat wait and ask again, three times at most.
- The model sees one phrase of at most 4 bars. In a longer range (up to 128 bars) the phrase repeats, and later chords are not taken into account. A replaced part stays silent in whole sections where it was silent.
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

### Progress up to 30 December 2026

Run `git log origin/0.18..HEAD` for local work and `git status -sb` for uncommitted changes. The module migration started after `e180b5e`.

- Step 6.4a, step 4.13 and step A.9 (the conversation) are complete.
- Step 4.12 complete. `src/workspace.js` separates project, selection and viewport updates. The header, the transport, the timeline, the lower editor and the sound list stay in the page after an edit. The alias `rev` is gone. The producer panel is created anew on purpose: a consent is never kept for another request, and the redraw takes 2 ms.
- Steps A.9a to A.9e: the model writes a whole beat, see below.

### Playback scheduling after 6.2c

The playback index lives only for the current transport session. An in-place move must use `commitNotes()` to invalidate the corresponding note array. The first interval of a loop still scans the notes for tails. The project format, lookahead and 28 ms timer are unchanged.

For a synthetic comparison against `9cf819b`, 60 tracks with 984 muted notes each were spread over 64 bars at 120 BPM with swing 0.18. Every third track used ducking. Across 60 ordinary 28 ms windows starting at step 256, the old scheduler read 78,720 note positions per window including repeated sidechain scans. The new average was 271.2 including one shared drum scan. The reproducible candidate test in `tests/schedule-index.mjs` counts only voice candidates (267 on average). These counts measure the search work and exclude synthesis and graph creation.

### Completed tasks

One task or sub-item = one local commit after its checks.

**Task 1 complete locally.** On 30 December, delaying the offline Undo write by 1.5 s reproduced the hang after the second guide check. Chrome reported `Page.javascriptDialogOpening` of type `beforeunload` with one write pending. The next `Runtime.evaluate` checking the new document timed out. The test now waits for writes, checks for failures and compares the reopened project ID and mix. It exercises one delayed write on every run. The confirmation in `src/io.js` and the timeout are unchanged. `node tests/browser.mjs` passed alone and with three small unit suites and the 1.5 s delay.

The beat, parts and conversation tests use `openHostedPage()` from `tests/sound-page.mjs`. They wait for pending writes and check for failures before leaving the offline page. The beat test delays the first write by 350 ms to exercise this path.

**Task 2 complete locally.** Vite follows all ES imports from `src/main.js`. The worker remains separate. Only `tests/studio-fixture.mjs` installs the prior test names on a disposable page. Production startup reads no test settings. Keep the main browser, saving, sound, editor and timing tests green when changing this boundary.

**Task 3 complete locally.** Genre names are matched as whole words in Ukrainian and English. The producer no longer treats "попередньому" as pop or "average" as rage. `tests/producer-plan.mjs` covers false matches and all 15 genres. `tests/chat-browser.mjs` checks that the proposals edit the current project without applying anything. As before, the scope control selects the bars to edit.

### The beat of a model (A.9a to A.9e)

`POST /api/beat` takes the approved plan, one of three steps and the parts written before. It reads and saves no project, so it has no approval token: the browser keeps the beat in memory and saves a new project only when the user decides. A phrase has four bars, one for the calm sections and one for the drop or chorus.

- `server/beat-protocol.ts` holds the instructions and the schema, `src/producer-beat.js` the steps in the page, `web/islands/ProducerBeat.tsx` the window. If two artists still sound close, change `beatInstructions` first.
- Every part also has a `tone` (a named sound of `src/core/beat-sounds.ts`), a `fill` (one bar that leads to the next section) and a `bridge` word.
- `server/reference.ts` reads one article of the English Wikipedia when the user agrees. At most 8 requests a minute for all accounts, and it obeys `Retry-After`. The text is untrusted data.
- A beat costs 4 credits with its plan, the site allows 8 a day for an account, so two beats a day. A closed tab loses a beat that was not saved.
- Groq allows about 8000 tokens a minute on the free plan and an answer has at most 4096. Check the size of a request before you add a field.

Not checked: a beat of a real model by ear. Known: some recordings in `src/pack.json` have a note that is an octave or more off (for example `v415`, `v416`, `v492`). Beats do not use them, old projects do, so they were left as they are.

Keep `selectModel()`, `prepare()` and `engineView()` in `src/coproducer.js` independent of `producerTalk` for `tests/engine-groups.mjs`.

### Only with a clear yes of the owner

- Every push.
- An update of the studio in Docker on the computer of the owner. It runs `d2990f8` and holds real projects: copy its database first and close all its tabs.
- A higher limit than 128 MiB for an account (`capacity` in `server/projects.ts`).
- Every step marked **ask** in the plan: Git history (0.4), the project worker (0.6), the database and the old scripts (1.4, 1.5), `dist/Studio.html` (5.2), opening the site (A.12), the subscription (A.13).
- Deleting the 60 old folders `tests/sound-chrome-*` (304 MB, ignored by Git).

The owner also tries the AI in the page and judges the music by ear (A.3).

### The computer

The owner uses it at the same time. Run one heavy command at a time and stop at once when asked. `npm test` takes a few minutes, because the tests that measure time and the one that writes much to the disk run alone. `test:speed`, `timing-browser` and `limiter-browser` measure time and need a quiet computer. Some files of the working copy have CRLF, keep the line endings as they are.

## 5. Rules that are easy to break

- The interface is English only (owner, 31 December 2026). Ukrainian is switched off, not deleted: `data-ukrainian` on `<html>` brings it back, and tests still use it. So write every text as `tr("Ukrainian")` with an entry in `src/english.js`; `tests/english-browser.mjs` finds the missing ones. The AI producer still understands Ukrainian requests.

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
