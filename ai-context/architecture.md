# Architecture

Current implementation of 0.18. See [dependency map, proposed contracts and migration checks](architecture-foundation.md) for the baseline and next steps. If the code and this file disagree, trust the code and fix this file.

## Build

`vite.offline.config.mjs` builds one private application bundle from `src/main.js`, including React, all JavaScript and TypeScript modules and the ZIP codec. It embeds the bundle, licenses, CSS and sound bank in `dist/Studio.html`. The app needs no script URLs, imports at runtime or network access to open from disk. `build.py` invokes the same configuration. The server still sets the title, hosted flag and network policy on startup.

Node 24 is the CI baseline. Run `npm ci` for TypeScript and Node development types. There are no npm runtime dependencies. Use `npm test` for the verifier, `npm run test:compiled` for the [compiled server check](../docs/SERVER-BUILD.md) and `npm run test:full` for the verifier plus Chrome integration and audio suites. Docker runs separately in CI.

## Browser code

`src/main.js` starts the offline editor or the account client after module initialization and custom element registration. `src/offline-core.ts` re-exports pure logic. Cross-module dependencies use ES imports. Keep calls across cyclic UI imports inside handlers, after startup.

`src/state.js` owns the document, history, selection and navigation stores and groups transient controls by feature. Read the current document at use time. Preserve its identity during edits, and check its revision before applying asynchronous results. `src/studio.js` composes eight groups of actions from `src/actions/`. `src/view-store.js` invalidates the snapshot before notifying subscribers. React components import this API through `web/studio.ts` without any window binding.


| Files | Job |
| --- | --- |
| `core/project-time.ts` | Section lookup, duration and loop bounds. The legacy `cycleRange()` in desktop.js supplies the current editor state. |
| `core/clip-regions.ts` | MIDI clips of a track, cutting an audio clip, moving and repeating sections. |
| `core/section-edits.ts` | Insert, resize, delete and shift a section with everything in it. The commands that use it are in project-commands.ts. |
| `core/reference-analysis.ts` | Tempo, key, chords and loudness steps of a reference track. The page and the file input remain in analysis.js. |
| `core/vocal-pitch.ts` | Pitch of a sung clip and tuning to the key. The new tracks are made in analysis.js. |
| `core/sound-search.ts`, `core/mix-advice.ts` | Library search by words in both languages, order by measured length and brightness, and advice from measured levels by fixed limits. The panel state is in producer-sounds.js, the measurement in audio-tools.js. |
| `core/time-stretch.ts` | Length and pitch of an audio clip, trim and reverse. `clipBuf()` in audio.js decodes the file, creates the AudioBuffer and keeps the results. |
| `core/producer-plan.ts` | Style, tempo, key and length in a request, note edits by rules, key change. New songs, descriptions and approval remain in producer.js. |
| `core/producer-wish.ts`, `core/song-snapshot.ts` | Wishes in plain words without a model, short facts, levels by the role of a track. The numbers of the song that a model gets: the server builds them, the browser shows the same text to the user. |
| `core/beat.ts` | A whole beat by a model: sections of a plan, the schema and checks of two parts, what the model gets, the finished notes in a new project. Shared with `server/beat-protocol.ts`. `producer-beat.js` holds the unfinished beat in memory, waits between requests (`pause` in `freeEngines`) and saves a new project; `web/islands/ProducerBeat.tsx` shows it with a small map of all parts, drawn from the notes that are written already. |
| `core/beat-sounds.ts` | The named sounds that a model can choose for a new beat (kits, basses, instruments), their settings and the numbers `bright`, `drive`, `echo`, `space`, `swing`. `gain` makes the sounds of one list equally loud, measured with `bounce()` and `masteringMetrics()`: measure again after a change of a preset. `roots` holds only recordings whose pitch was measured, because some notes in `pack.json` are an octave off. |
| `../server/reference.ts` | Looks up an artist or a genre in the English Wikipedia for a whole beat. Only the name leaves. At most 8 requests a minute for all accounts, because Wikipedia allows 10 to a client without a contact address, and silence after a 429. Answers stay in memory for a day. |
| `core/project-commands.ts` | Text commands and the tempo, key, clip, section, fade, name and note edits that they make. Instruments, drums, mixer and effects, the preview and its approval remain in producer-actions.js. |
| `core/project-report.ts` | "Done" after an edit: what differs between the project before and after it. |
| `separate-signal.ts` | Four-layer stereo separation on PCM arrays. The dialog is in `web/islands/AudioLayers.tsx`. Cancellation, WAV export and project edits stay in `src/separate.js`. |
| `music.js` | Project model, composing rules, `$`, `esc`, `copy` |
| `core/edit-history.ts` | Typed undo and redo stacks. Retains 18 edits in memory and exports the last 12 undo entries in the existing offline format. Snapshots share the tracks that did not change, so they are read-only: clone before editing. |
| `core/document-store.ts` | Owns active document, revision and session status. Normal edits preserve document identity for playback. Opening, restoring and applying an approved replacement publish a new reference. The dashboard placeholder is inactive. |
| `core/live-notes.ts` | Playing by hand: letters to notes, MIDI messages, held notes, grid, merging a recorded take, count-in and tap tempo. |
| `core/auto-mix.ts`, `core/tone-match.ts` | Rules of the automatic mix (role of a track, fader, pan, equalizer, compressor, space) and the tone match of the master with a genre curve or a reference. |
| `core/limiter.ts` | Look-ahead peak limiter from standard Web Audio nodes. No AudioWorklet, because the server CSP allows no script URLs. |
| `core/audio-timing.ts` | Delays of the mix in sample frames, removal of the delay from a render, the position of the first beat inside a recorded file, the moment when a sound is heard, and the averaged start of playback. |
| `core/level-meter.ts` | Movement of a level meter: the scale, the even fall, the mark of the highest level, overload. |
| `core/hand-pads.ts` | The notes of the six pads of an empty project: the key, four bars of harmony, the way of the melody. |
| `core/song-moments.ts` | Which notes begin now on the clock of the page, with loops, swing and a count-in. `src/stage.js` turns them into light. |
| `trial.js` | What the producer plays now. An option of a part: a ghost in the timeline and a mark on its card. A beat by a model, a card of the home page: a line over its picture. It goes away with the sound. |
| `core/automation.ts` | Automation curves: value at a position, checks, moving with sections, the straight lines that playback schedules. |
| `core/effects.ts` | Ids, ranges and extra numbers of rack effects, checks of the fields, links of sidechains (`tidyLinks()`). |
| `core/effect-nodes.ts` | Sidechain, de-esser, expander, filter, utility and doubler from standard Web Audio nodes, and forms of older effects whose amount can move. |
| `core/crossfade.ts` | Where an audio clip may overlap another one (`clipPlacement()`), the `cross` flag (`markCrossfades()`) and the equal-power envelope. |
| `core/match-eq.ts` | Average level of eight bands and the `eq8` gains that bring the mix closer to a reference. `matchTone()` in analysis.js measures the mix and sets the master. |
| `core/project-rows.ts` | Offline project rows in IndexedDB. Reads and writes a row in one transaction and refuses to overwrite a version that this tab did not open or write. |
| `core/editor-selection.ts` | Track, clip, focused note and multi-selection. Selection stays out of project files and undo snapshots. Restore rechecks track and clip bounds. |
| `core/editor-navigation.ts` | Typed owner for tab, pane, bar, scope and panel layout. All callers access editorNavigation directly. |
| `web/studio.ts` | Typed external-store subscriptions include narrow `useStudioSelector` subscriptions and key selectors for in-place project snapshots, reducing unrelated React rerenders. |
| `io.js` | Session save and import/export, recording, commit, undo and redo. Failed edits roll back. Saving and view updates happen after the store has published the new revision. |
| `audio.js` | Web Audio: `play`, `stop`, `graph`, `bounce` (render to file) |
| `ui.js` | DOM event handlers, `modal`, `notify`, `fail`, keyboard |
| `web/islands/StudioHeader.tsx`, `Transport.tsx` | Header, project title, undo/redo, playback, tempo, key and meter elements. BPM commits on native change. |
| `web/islands/Timeline.tsx`, `web/timeline.ts` | The timeline mounts as one React root. Its ruler, toolbar, track controls, MIDI previews and audio waveforms share the typed TimelineActions interface. |
| `workspace.js` | Mounts page layouts, updates the open project, selection and viewport independently and preserves scroll positions. |
| `desktop.js` | Timeline mounting, clip drag and collision checks, side panel. `transportUI()` and `showMaster()` in `mixing.js` update the play icon, time and meters directly during playback. `moveLine()` hands the playhead to the browser. |
| `web/islands/`, `web/editor.ts` | Editor tabs, lyrics, instrument controls, effects, audio clips, slice pads, note controls, piano roll and drum grid. EditorActions defines their action interface. |
| `editor.js`, `roll.js`, `mixing.js` | Editor mounting, selection, drag and resize gestures, guarded edits, playback updates and mixer operations. Audio decoding and the scheduler stay outside React. |
| `desk.js`, `panels.js`, `online.js` | Sound browser, library, online sounds |
| `export.js`, `web/islands/ExportDialog.tsx` | Files of the open project (WAV, stems, MIDI, JSON) and the measured mix |
| `home.js`, `web/home.ts`, `home.css` (`hm-`) | Projects page, its cards, trash, ZIP of all projects. `projectCard()` is the one form of a card for both modes. `listen()` plays a card. `web/islands/StartPage.tsx` is the page of a visitor: `demoView()` gives the picture its notes, `playDemo()` plays them, `arrive()` opens the offline page at what a link of the start page names, `tellProducer()` an empty project with the chat |
| `templates.js` | Starters in "New project". They are written by `create()`, the dialog shows and plays the project that it opens. `demoBeat()`: the beat of the start page, always the same |
| `sharing.js`, `account.js`, `account.css` (`ac-`) | Access dialog; server mode: sign-in, sync, read only projects (`localDesk`), account |
| `session.js` | Loop range, clip mute and cut, notes, session history, VST rendering, import of stems |
| `producer-chat.js`, `web/islands/ProducerChat.tsx`, `Chat*.tsx` | The chat with the producer: messages, one turn at a time, a queue, Stop, undo of a change. A turn reads the wish by the rules (`core/producer-wish.ts`) or by a model (`/api/assistant`) and gives jobs to `producer-jobs.js`. `drawProducer()` creates one `<studio-producer>` and later only refreshes it. `<studio-producer-prompt>` is the small prompt for a narrow page |
| `producer-jobs.js` | What a wish can start: edits, a part, a beat, sounds, stems, notes, export, analysis. Each job shows a card and changes the project only after an answer |
| `producer-consent.js`, `producer-history.js` | The permission for one service, project and kind of data (localStorage `us2.producer.consent`). The saved messages: `/api/projects/<id>/chat` or localStorage `us2.chat.<id>` offline |
| `coproducer.js`, `producer.js`, `producer-actions.js`, `producer-parts.js`, `producer-beat.js`, `producer-sounds.js`, `producer-talk.js` | Models and the texts of the consent, plans by rules, commands with preview and apply, three options of a part, a whole beat, sounds and measurement, the last wishes that go along with a request |
| `analysis.js`, `audio-tools.js`, `mastering.js`, `separate.js` | Sound analysis and processing |
| `hand-pads.js`, `web/islands/HandPads.tsx` | Six pads over the timeline of an empty project. The first touch starts `play()` with `round`: a loop of its own with a click in the first pass. Notes wait in `live.takes`, the song gets them only after "Keep it", as one step |
| `live-play.js`, `web/islands/LivePlay.tsx` | Letter keys, Web MIDI, recording of notes, count-in, click settings. Components: `studio-play-keys`, `studio-midi-input`, `studio-count-in`. |
| `mix-master.js`, `web/islands/MixMaster.tsx`, `Mastering.tsx` | The Mix & Master window: parts, automatic mix, master. `mastering.js` holds the last step. |
| `i18n.js`, `english.js` | `tr()` and the English dictionary. Ukrainian text is the key |
| `icons.js`, `fflate.cjs`, `pack.json` | Icons, ZIP library and sounds. Do not read them, they are huge |

`tests/studio-modules.mjs` compares the action names and callable exports in `src/studio.js` with the TypeScript API independently of `src/studio.d.ts`. It also rejects duplicate action names across groups.

The smoke test first opens the unmodified production file and checks that the editor can be opened without globals. For white-box checks, `tests/studio-fixture.mjs` instruments a temporary copy of the same bundle before startup. Its named accessors are only present in the test copy. Keep the entry call and identifiers readable or update that fixture when changing bundlers. No real accounts or files are used.

## Project format

Version field `v: 2`. Times are in sixteenth notes: `s` start, `d` length, `n` MIDI pitch, `v` velocity 0 to 1. One bar is 16. A project has at least 6 tracks with fixed roles. Built-in sounds have ids like `v284`. User sounds start with `u` and are described in `assets`. A project file (JSON) has their audio there as base64, a project on the server has `parts` instead, see "Storage". The exact rules are in `validate()` in `server/projects.ts`.

Optional fields. A project that does not use them does not have them, and import never adds them:

- `track.curves` and `master.curves`: `{ vol?: [{s, v}], pan?: [{s, v}] }`. Straight lines between the points, the first and last value hold outside them, two points at one `s` are a jump. `vol` is a factor from 0 to 1.5 on the fader, `pan` replaces the pan knob. At most 2000 points. Replace the array in an edit, do not change it in place: playback compares the array.
- `rack[i].curve`: the same for the amount `v` of that effect. It moves with the effect.
- `rack[i].set`: the numbers of the newer effects by name, see `effectNumbers`. A missing number has its default.
- `rack[i].source` of a `duck` effect is the `link` of another track. Never store the number of a track: tracks move. `commit()` and import call `tidyLinks()`. It drops the link of a copied track and the source of a deleted one, so a sidechain never moves on to another track by itself.
- `note.cross` on the later of two overlapping audio clips makes the overlap an equal-power crossfade. Without it both simply sound, as in older projects.

The server entry point is `server/main.ts`. Run `npm start` to compile and start `.server-build/server/main.js`. Docker runs the compiled `server/main.js`.

## Storage

| Mode | Where |
| --- | --- |
| Offline | IndexedDB `UAStudio2` (stores `music`, `audio`) and localStorage keys `us2.*`, `us.language`, `us.model` (last chosen AI model, server mode). In server mode only the `us2.*` keys of the screen and the metronome (the list is in `src/state.js`) and `us2.favs.<user id>` |
| Server | SQLite, path in `STUDIO_DB_PATH`, otherwise `studio-local.sqlite` in the repository root. In Docker: volume `studio-data`, file `/data/studio-local.sqlite` |

SQLite runs in WAL mode. New data can sit in the `-wal` file next to the database. A copy of the `.sqlite` file alone can be empty: stop the server and copy all files that start with the database name.

The server copies its database by itself (`server/backup.ts`, for the owner: `docs/BACKUP.md`). `main.ts` calls it before `studio()` opens the database and then every hour. A copy is due once a day and when the code of the program differs from the one in the name of the last copy. A worker thread runs `VACUUM INTO` beside the database, checks the result and carries the finished file to the folder for copies: SQLite is about ten times slower in a folder of Windows mounted in Docker. Equal data gives equal bytes, so a copy that would repeat the last one is dropped. Otherwise an idle studio would push out the good copies. `server/restore.ts` puts a copy back, ends all sessions and keeps the replaced database under another name.

Audio on the server is not in the project JSON. The browser cuts a sound into parts of at most 3 MiB, sends them to `POST /api/audio` and then saves the project, whose asset lists the parts by SHA-256. `server/audio.ts` keeps them in two tables:

- `audio`: the parts of an account. Equal parts are stored once. Each row keeps its full `bytes` for display. The owner sees `accountBytes` with duplicate parts counted once across active projects. The trash has a separate 128 MiB limit, with the same rule.
- `audio_use`: which project or trash row uses a part. A part goes when nobody uses it any more. Parts that no project took are removed after an hour, or earlier when the waiting parts of an account exceed 128 MiB.

If a save names parts that the server does not have (undo, a copy of a shared project), it answers 410 with `missing`, and `drain()` in `src/account.js` sends these sounds again. A project saved before step 6.4 keeps base64 in its JSON. It opens as before and moves to parts with its next save from the page.

A deleted project waits in `bin`. Its version, members and chat wait in `bin_version`, `bin_members` and `bin_chat`, and `restore()` in `server/library.ts` brings all of it back under the same address. A row of `bin` without `bin_version` comes from an older server and gets a new address.

Access to a project on the server: `accessible()` in `server/library.ts` runs on every request and returns the role. `editors` holds the people who may change a project, `listeners` those who may only open, play and copy it. With a row in both, the listener wins. A route that writes must refuse the role `listener`. The page checks the same in `commit()`, `save()` and recording, but only to explain it to the user.

The account (`server/accounts.ts`): `GET /api/account` and `POST /api/account/name`, `/sessions`, `/password`, `/delete`. `session_devices` keeps the browser name and start of a session, sessions of earlier versions have no row there. `remove()` deletes an account in one transaction. **A new table with data of a user must be added to `remove()` and to the list in `tests/accounts.mjs`.**

Offline data belongs to the page address. If the file moves or the address changes, the browser shows an empty project list. Do not change the database name or keys.

Saving never replaces work it has not seen:

- **Offline** rows carry a `stamp` that changes with every write. The field belongs to the row, not to the project format. When the stored stamp is unknown to the tab, `keepBothOffline()` in `io.js` gives the open project a new id and the name suffix "копія", and the stored version stays. Rename, trash, restore and purge also work on the stored row, not on the list in memory.
- **Server** saves send the `version` they are based on. After 409 `resolveConflict()` in `account.js` does the same with a new server project. If the server already holds what this tab sent earlier without getting an answer, it only takes over the version. A create request has a `key`, so a repeated one does not make a second project.
- Lost connections, 408, 429 and 5xx are repeated after 2, 5, 15, 30 and then every 60 seconds, and at once when the browser is online again or the user returns to the tab. Other errors wait for the user.
- `showSaveNotice()` tells the user where both versions are and stays until it is closed.

## Speed

- The shell in `workspace.js` depends on the page, project ID, language, layout and visible panels. Within that shell, `refreshProject()` updates transport, timeline and the current editor. It reuses the sound list until its stock changes and keeps the chat, which asks its controller for a new view.
- `refreshSelection()` changes the producer target and the sound destination. `refreshViewport()` leaves both panels alone during zoom, note selection and canceled gestures. Neither builds a page template in an open editor.
- So the timeline islands live longer than one edit. An input there needs a controlled `value` or must be set again in its `ref`, and an effect that reads a note depends on `view`, because notes change in place.
- `finishInput()` first takes the focus away from a field in `#app`. A half typed value is then saved before the page is replaced, not in the middle of it.
- `MidiPreview` draws one path for many notes of similar force, not one element per note. Notes that overlap go to different paths, otherwise their colors would not add up. It compares the numbers of its notes with the last drawing and draws again only when they differ.
- `restore()` in `edit-history.ts` copies only the tracks that differ. Equal tracks move over from the old live document, so after an undo a track object can be the same as before. Check the revision, not only the identity of a track.
- Undo entries and offline rows share unchanged tracks. IndexedDB stores a shared object once. The fields of the row are the same as before, but tracks inside its history can be one shared object. An older copy of the page opens the project correctly, its undo can then show a wrong step.
- `tests/speed-browser.mjs` measures the edit time and compares an updated timeline and transport with rebuilt ones after 27 kinds of change. `tests/editor-browser.mjs` does the same for the panes of the lower editor and for the side panels after a change of selection or zoom. Fields in a panel that stays in the page get their saved value from `nativeChange(save, value)`. `CPU_SLOWDOWN=2` imitates a slower computer.

## Audio timing

- At startup `src/main.js` calls `connectAudio()` once. It supplies the sample library, utilities, shared playback state, live project and position getters, preview controls and output handlers. `src/audio.js` imports only `offline-core.ts`. Browser playback and offline export still share `graph()` and `schedule()`.
- The 28 ms scheduling timer uses `AudioContext.currentTime`. The output handler reads the stereo levels. `src/core/playback-display.ts` keeps the peaks and queues at most one animation frame. A stop cancels that frame and refreshes the position immediately. The timer and UI still share the browser main thread. Heavy synchronous work there can still delay scheduling.
- The position (`live.position()`, the cursor, the clock in the bar) is the place that is heard: `heardAt()` in `core/audio-timing.ts` adds the delay of the mix and of the device (`getOutputTimestamp`). Only the scheduler uses the audio clock itself. So a pause and a loop switch go on from the heard place, and the transport ends when the end of the song is heard.
- The playhead, its triangle in the ruler and the needle of the piano roll are led by the browser. `moveLine()` in `desktop.js` gives each of them one linear animation for the whole way (`live.path`) that begins at `live.began()`. Later levels only correct a start that is more than 10 ms away, and a stop puts the line on a whole pixel. Do not move them from a script in every frame: `AudioContext.currentTime` goes in blocks of about 10 ms, so the line would tremble, and every such frame makes Chrome sort the layers of the page again (about 1 ms, measured on 31 December 2026). An animation of `transform` also goes on while the page is busy.
- `tests/audio-transport.mjs` loads the engine in Node without a DOM and checks cancellation, cursor restore and independent peaks. `tests/editor-browser.mjs` holds frames in Chrome while the playback clock advances.

- Live playback builds a per-session note index in `src/core/schedule-index.ts` before choosing the transport start time. Each note belongs to one four-step bucket by raw start position. The index stores offsets into the original array. A query expands the window for swing, preserves source order and leaves the exact time check to `schedule()`. The start of playback, seeks and loop restarts scan the notes directly to include earlier sustaining clips. Offline renders skip the index entirely.
- Keep live edits to note timing inside `commitNotes()`. It invalidates the current array before changing notes in place. New arrays and length changes are detected automatically. The next window rebuilds just the affected track. Gain and pan changes do not discard note indexes. Each scheduling window computes automation boundaries once and shares the raw kick times across ducking strips.
- `DynamicsCompressorNode` delays its signal by 6 ms. `mixDelays()` counts the active compressors and smooth limiters, `graph()` and `schedule()` delay the other tracks to match, and `bounce()` cuts the common delay from the start. A project without a compressor gets no extra node. A new effect with its own delay must be added to `effectFrames()`, which `mixDelays()` uses.
- A delayed track gets its sound in two ways. Samples and clips start later. Synthesized sound goes through a mono delay line before the rack. Do not put clips into a `DelayNode`: Chrome empties it when the number of channels changes, so the end of a stereo clip disappears. Do not start a synthesized kick later: its phase in Chrome depends on the place inside a block of 128 frames.
- The panner plays a mono track 3 dB lower than a stereo one. An inserted node must therefore keep a mono track mono. `DynamicsCompressorNode` cannot, the smooth limiter does it when all sounds of the track are mono.
- Automation, ducking and the metronome are scheduled at `when + bus.aligned`, because they act after the compensation. Notes are scheduled at `when`.
- A take stays on the bar line. Its `from` hides the part of the file before the moment when the performer heard the first beat: output delay (`getOutputTimestamp`), input delay (`getSettings().latency`), the delay of the mix and the 6.5 ms that Chrome's Opus encoder adds without declaring it.
- The browser does not tell which 10 ms block starts a `MediaRecorder` file. Three short probe recorders start 2.5 ms apart before the take. A probe with the same first samples got the same block.
- The offset is measured once, when playback starts. An edit during recording restarts playback, and the rest of that take is then late by the gap.

## Automation, sidechain and effects

- `graph()` collects parameters that follow a curve in `bus.moves`, `schedule()` writes the part of each window. Every parameter is late by the delay of the effects before it, so curves stay on the grid of the audio. Without a curve there are no extra nodes.
- An effect with a curve is always in the signal path, also at zero, and counts in `mixDelays()`. `inPath()` decides that for the graph and for the delays.
- Drive, crush and limit are one `WaveShaper` whose shape cannot move. With a curve they use another set of nodes that sounds the same at a constant amount.
- `duck` listens to the raw sound of its source, before the effects and the fader. So a muted track is a silent key, and two tracks can duck each other without a loop. A stem renders the key without its sound. The older `track.duck` for kicks stays as it is.
- The six newer effects have no delay. An effect that has one belongs in `effectFrames()`.
- The level detector uses a feedback loop of `DelayNode`s. `dispose()` breaks it when playback stops.
- `denoise` is a downward expander. It lowers pauses and does not remove the noise under a voice. Do not promise more in a text.
- Chrome sums the inputs of a node in no fixed order, so two renders of one project differ in the last bits. To prove that a change keeps the sound, compare the calls that build the graph, not only the samples.
- `tests/automation-browser.mjs` renders all this in Chrome and edits the lane with the mouse and the keyboard.

## Playing by hand and the automatic mix

- A count-in starts playback before the bar of the take. The take begins at the bar line as without a count-in. `tests/play-browser.mjs` checks both.
- A note played by hand goes through the instrument and effects of its track, but not through the mastering stage while the transport is stopped.
- Recorded notes use the output delay of `heardAt()` in `io.js`, so they land where the player heard the beat.
- A rack card with `auto: true` was made by AutoMix or the master. The next run replaces only these cards. The effects of the user stay, except that an existing reverb takes the common amount.
- AutoMix measures 20 seconds of the busiest place. The master renders the whole song at least four times, so a long song takes a minute or more.

## Limiters

- A rack effect `limit` with `smooth: true` is the look-ahead limiter. Without the flag it is the hard clip of older projects. Never add the flag on import: it changes the sound. `limiter()` in `music.js` makes a new one.
- The last smooth limiter of the master works after the fader and mastering and replaces the output saturation. A `raw` render leaves it out, because mastering measures the signal before the output stage.
- The delay is 255 frames at 44.1 and 48 kHz, 511 at 96 kHz. `mixDelays()` compensates it.
- It holds the ceiling for samples. Between samples a tone was 3 dB higher, so it is not a true-peak limiter.
- `src/limiter-compare.js` renders both versions of up to 20 seconds and lets the user switch by hand.

## Server facts that surprise people

- It accepts one exact address and answers 403 to any other. Without Docker it is `http://127.0.0.1:8767`. In Docker `STUDIO_LOCAL_ORIGIN` makes it `http://localhost:8767`. Google sign-in depends on this address.
- The port 8767 is fixed in code. `STUDIO_HOST` changes only the network interface it listens on.
- The page itself is sent with `ETag` and gzip and the browser may keep it (`no-cache`: it asks every time). Everything under `/api/` stays `no-store`.
- It imports `src/mix-plan.mjs` and `src/core/part-options.ts` with its imports, so it does not run without `src/`.
- VST3 works only on Windows with files in `.vst-env`.
- `STUDIO_HTTPS_ORIGIN` switches on public mode: secure cookies, no password registration, no free AI engines.
- AI is off until it is configured. Every provider has its own conditions in `provider.ts` and `free-providers.ts`.
