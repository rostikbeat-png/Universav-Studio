# Look and layout

The owner asked on 31 December 2026 for a studio that works like Veena (daw.veena.studio): one page with a rail, one bar, the timeline, a dock for what is selected and a chat with the AI producer. We take the way of working. Name, logo, icons, texts, sounds and code stay our own: never copy theirs.

On 1 January 2027 the owner asked for tracks built like in Ableton Live: the whole clip in the colour of its track, square corners, a thin row with the name, flat notes, a detailed wave. The head of a track is a block of its colour with the name, then a small mixer: the number lights while the track sounds, S, record, volume and pan as flat fields with the value, FX. A channel of the mixer has the same parts. We take the build. Their icons, font, name and exact colours are not ours to copy.

## Zones of the studio page

| Zone | Size | What is in it | Owner in code |
| --- | --- | --- | --- |
| Rail | left, 56 px | Library, notes, analysis, mixer, Mix & Master, master FX, below: help, language, account | `web/islands/StudioRail.tsx` |
| Bar | top, 56 px | Back, project name, save state, undo, redo. Middle: upload, new MIDI clip, tempo, meter, key, rewind, play, record, loop, grid, metronome, split, mute. Right: share, export, producer | `web/islands/Transport.tsx` |
| Library | left column, closed at the first start, opens from the rail | Sounds, instruments, own files | `src/desk.js` |
| Timeline | centre | Sections, ruler, tracks in three heights (the button by the zoom), clips | `web/islands/Timeline*.tsx`, `TrackLabel.tsx` |
| Dock | below the timeline, only while something is selected | Notes or beat grid with the instrument, waveform, track FX, mixer, master FX, lyrics | `src/editor.js`, `src/roll.js` |
| Producer | right column | Chat | `web/islands/ProducerChat.tsx` |

Below 1000 px the page is a small studio: name row, transport row, timeline, and the prompt of the producer at the foot. Panels open over the page.

## Tokens

All colours come from `src/tokens.css`. Do not write a new colour in another file, except in a drawing. Do not use violet or mint.

- `--bg` black page, `--surface` boxes, `--card` and `--raised` things on a box, `--field` inputs, `--hover`.
- `--line` borders, `--edge` borders of floating windows.
- `--ink` text, `--sub` second text, `--muted` status lines.
- `--ac` blue text, active icons and focus. `--accent` a filled main button with white text. `--navy` with `--navy-line` an active control.
- `--track-drums` to `--track-audio` one colour for every kind of track. A row of the timeline gets it as `--c`. `--lane-fill` and `--lane-on` the lanes behind the clips.
- `--clip` notes and waves, `--clip-body`, `--clip-head` the row with the name, `--clip-line` the edge, `--head` the block with the name of the track. Where one track is shown (its row, the dock, its channel in the mixer, a part that the producer offers) `tokens.css` makes them from `--c`, elsewhere they are blue. A track that does not sound is grey, and so are its clips. The map of a project on the home page and the drawing of the studio on the start page have the same colours.
- `--lit` only the number of a track that is on.
- `--meter-low` to `--meter-over` the level meters only. Rules of their movement: `src/core/level-meter.ts`. In the mixer the numbers beside a meter say how many dB below 0 it is.
- `--green` play and the playhead only, also "done". `--danger` record and delete.
- A dialog starts at its first field, the chosen option or the control with `data-start`, never at Close (`modal()` in `src/ui.js`). Behind it is a plain dark cover without blur.
- `--round` boxes and dialogs, `--round-small` buttons and inputs.

While the song plays, the piano roll and the beat grid light what sounds now: the notes, their keys and the keys that the user holds (`lightNotes()` in `src/roll.js`). The light is a brighter colour of the track, never green.

## Rules

1. A box is `--surface`, a 1 px `--line` border and `--round`. No shadows inside the page, only below floating windows.
2. Icon buttons are 34 px, without a border until hover or active. Text buttons have a border. One filled `--accent` button per box.
3. Text 13 px, second text 12 px, never below 11 px. Names in sentence case. No capitals except units.
4. Status is one grey line that says what happens now. An error says what happened and what to do. Never pretend that something worked.
5. Every control works with the keyboard, has a name for screen readers and a visible focus. Animations stop with `prefers-reduced-motion`.
6. The interface shows English. Every text has an entry in `src/english.js`.
7. A new part of the page has its own CSS file with one prefix for its classes. Do not add rules for the parts of others.
