# Look and layout

The owner asked on 31 December 2026 for a studio that works like Veena (daw.veena.studio): one page with a rail, one bar, the timeline, a dock for what is selected and a chat with the AI producer. We take the way of working. Name, logo, icons, texts, sounds and code stay our own: never copy theirs.

## Zones of the studio page

| Zone | Size | What is in it | Owner in code |
| --- | --- | --- | --- |
| Rail | left, 56 px | Library, notes, analysis, mixer, Mix & Master, master FX, below: help, language, account | `web/islands/StudioRail.tsx` |
| Bar | top, 56 px | Back, project name, save state, undo, redo. Middle: upload, new MIDI clip, tempo, meter, key, rewind, play, record, loop, grid, metronome, split, mute. Right: share, export, producer | `web/islands/Transport.tsx` |
| Library | left column, opens from the rail | Sounds, instruments, own files | `src/desk.js` |
| Timeline | centre | Sections, ruler, tracks, clips | `web/islands/Timeline*.tsx`, `TrackLabel.tsx` |
| Dock | below the timeline, only while something is selected | Notes or beat grid with the instrument, waveform, track FX, mixer, master FX, lyrics | `src/editor.js`, `src/roll.js` |
| Producer | right column | Chat | `web/islands/ProducerChat.tsx` |

Below 1000 px the page is a small studio: name row, transport row, timeline, and the prompt of the producer at the foot. Panels open over the page.

## Tokens

All colours come from `src/tokens.css`. Do not write a new colour in another file, except in a drawing. Do not use violet or mint.

- `--bg` black page, `--surface` boxes, `--card` and `--raised` things on a box, `--field` inputs, `--hover`.
- `--line` borders, `--edge` borders of floating windows.
- `--ink` text, `--sub` second text, `--muted` status lines.
- `--ac` blue text, active icons and focus. `--accent` a filled main button with white text. `--navy` with `--navy-line` an active control.
- `--clip`, `--clip-body`, `--clip-head` clips and notes. `--green` play and the playhead only, also "done". `--danger` record and delete.
- `--round` boxes and dialogs, `--round-small` buttons and inputs.

## Rules

1. A box is `--surface`, a 1 px `--line` border and `--round`. No shadows inside the page, only below floating windows.
2. Icon buttons are 34 px, without a border until hover or active. Text buttons have a border. One filled `--accent` button per box.
3. Text 13 px, second text 12 px, never below 11 px. Names in sentence case. No capitals except units.
4. Status is one grey line that says what happens now. An error says what happened and what to do. Never pretend that something worked.
5. Every control works with the keyboard, has a name for screen readers and a visible focus. Animations stop with `prefers-reduced-motion`.
6. The interface shows English. Every text has an entry in `src/english.js`.
7. A new part of the page has its own CSS file with one prefix for its classes. Do not add rules for the parts of others.
