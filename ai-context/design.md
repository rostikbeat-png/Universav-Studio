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

In the timeline a clip is brighter while the playhead is inside it, a note strikes the playhead in the colour of its track (louder is brighter), the icon of the track swells, and Play beats with the kick (`src/stage.js`). These lights are written in the frames that the playhead needs anyway: an animation of its own for every note made a large song a third more expensive to draw. With `prefers-reduced-motion` only the clips are lit.

An option of the producer stands in the timeline as a ghost while it is heard: pale, dashed, with the word "Trying", so nobody takes it for a part of the song. A new part opens from left to right once, after "Add".

Everything that plays shows where it is: a green line runs over the option of a part, over the map of a beat, over the card of a project or a template, and over the picture of the start page. The element is always `#trialLine` in the picture.

The picture of the start page (`StudioPicture.tsx`) is drawn from the notes of a real beat, and Play on it plays those notes. Never draw notes there that are not in the song: the line under the picture promises it.

## The first minutes

- The start page lets a visitor in without an account: a button beside "Create a project", four wishes and the beat of the picture are links to `/offline`. A link names a wish by its number, never by its text. On the public site there is no offline page: the wishes ask to sign in, and the chosen one waits in the field of the producer.
- What is not set up is not shown. The button of Google and its explanation are on the page only when they work; on the public site always, because nobody can come in there without them.
- There are three ways to begin, always in this order: from a beat, with the producer, empty. Without projects they are three large cards, later the first card of the shelf; the dialog with the templates ends with the last two.
- An empty project can be played at once: six pads over the timeline, by mouse, finger or the keys 1–6. Every touch fits the key. The pads disappear with the first note of the song and do not come back after "Hide".
- A template plays under a resting mouse after 350 ms, like an option of the producer (`web/useHoverPlay.ts`). A finger and the keyboard have the button.

A beat that a model writes has a small map in its card: a row in the colour of every part. The notes of an answer draw themselves in once, a line runs over the map while the beat is heard. While the model writes, the map is all that the card shows of the work; the list with the sounds and "Write again" comes when the work is finished or stopped. The card comes into view with its first line when the work starts, stops or is finished.

## Rules

1. A box is `--surface`, a 1 px `--line` border and `--round`. No shadows inside the page, only below floating windows.
2. Icon buttons are 34 px, without a border until hover or active. Text buttons have a border. One filled `--accent` button per box.
3. Text 13 px, second text 12 px, never below 11 px. Names in sentence case. No capitals except units.
4. Status is one grey line that says what happens now. An error says what happened and what to do. Never pretend that something worked.
5. Every control works with the keyboard, has a name for screen readers and a visible focus. Animations stop with `prefers-reduced-motion`.
6. The interface shows English. Every text has an entry in `src/english.js`. Words are those of a musician: what works without a model is "without AI", never "rules", and a price stands only on what costs credits.
7. A new part of the page has its own CSS file with one prefix for its classes. Do not add rules for the parts of others.
