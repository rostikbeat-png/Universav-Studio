# Workspace updates

Step 4.12 is complete. The tables below record the original audit. In the current code, `src/workspace.js` handles project changes with `refreshProject()`, track and bar changes with `refreshSelection()`, and zoom and note selection with `refreshViewport()`. The latter two reuse the shell and timeline. Tests compare in-place updates with a fresh mount in `tests/editor-browser.mjs` and `tests/speed-browser.mjs`.

## Original callers of `render()`

Audit of 28 December 2026 for step 4.12. `render()` in `src/desktop.js` is called from about 40 places in `src/`. They fall into five groups. The header, the timeline (step 6.3), the transport and the open pane of the lower editor (29 December 2026) stay in the page when the open panels are the same. The sound browser stays too, until a sound comes to the library or leaves it (`soundStock` in `desk.js`). The producer panel is created again after an edit, but not for zoom, clip tools, arming or picked notes. The audio pane is also always new, because its waveform and slices belong to one clip.

| Group | Where | What really changes | Replacement |
| --- | --- | --- | --- |
| Another page or project | `navTo`, `switchTo`, `init`, `showMixer`, `toggleLanguage`, account and library callbacks | Everything | Keep a full rebuild. It is rare and its cost does not matter |
| Panels open, close or move | `producerToggle`, `toggleBrowser`, `setPanel`, swap side, window resize | The frame and its sizes | Keep for now. Later one React layout component |
| An edit | `publishEdit` in `io.js` (every `commit` without `keep`), `flip` | Timeline, editor, transport, context line of the producer | Done: transport, editor pane and sound browser |
| Selection and view | `goBar`, `focusTrack`, `zoomTime`, `fitTimeline`, `setCycle`, `clipMode`, `armLane`, `laneEffects`, note selection in `roll.js` | Timeline and editor only, the project is the same | Done: `render('view')` leaves both side panels alone. `render('place')` (track, bar, clip, cycle) keeps the sound list and changes only its target line. The producer panel must be drawn again there: its places, targets and texts follow the selected track and bar |
| Undo of a gesture | Refused drags in `roll.js`, `editor.js` and `desktop.js`, `onpointercancel` | One control goes back to the saved value | Done: `render('view')` |

What each replacement must keep, found in the review of step 6.3:

1. A half typed field is saved before anything is replaced. Otherwise its edit runs in the middle of the redraw. A take was lost this way.
2. A node that stays in the page gets the click after a drag. The old code never saw that click.
3. A component that lives longer than one edit must read its values again: the project changes in place.
4. Scroll positions of `#arr`, `#roll`, `#body`, `#sounds` and `#talk`.
5. `tests/speed-browser.mjs` compares an updated timeline with a rebuilt one. A new panel that stays in the page needs the same comparison. The panes of the lower editor have it in `tests/editor-browser.mjs`.

The owner approved this order on 29 December 2026: transport, then the lower editor, then selection of a track or a bar, zoom and the cycle without the sound browser and the producer panel. One commit for each.
