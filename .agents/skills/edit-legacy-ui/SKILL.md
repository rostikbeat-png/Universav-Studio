---
name: edit-legacy-ui
description: Safely change the current browser UI in src/*.js and src/*.css (plain JavaScript, global scope, HTML strings). Use for any bug fix or feature in src/ that is not a migration to React (інтерфейс, кнопка, панель, стилі, переклад, виправити баг).
---

# Edit the legacy UI

`vite.offline.config.mjs` glues all `src/*.js` files into ONE script in a fixed order. There are no imports. Every top-level name in every file is shared by all files.

## Steps

1. Run the `verify` skill. It must be green.
2. For every name you want to change, find who uses it:
   ```
   node .agents/skills/edit-legacy-ui/scripts/where.mjs commit
   node .agents/skills/edit-legacy-ui/scripts/where.mjs --module mixing
   ```
3. Make the smallest edit that solves the task. Do not reformat other lines.
4. Run `verify` again. Commit `src/` and `dist/Studio.html` together.

Never edit `dist/Studio.html` by hand. It is generated.

## How the app works

- `p` is the open project. `sel` is the selected track, `bar` the current bar, `tab` the page, `pane` the editor pane.
- `render()` in `src/desktop.js` rebuilds the page from strings with `innerHTML`. Only the header, the transport, the timeline and the open editor pane stay and are updated in place while the open panels are the same. Use `render('view')` when only zoom or picked notes changed and `render('place')` when the selected track or bar changed; after an edit always the plain `render()`. Anything you add to the page by hand disappears on the next `render()`.
- `$('name')` is `document.getElementById('name')`. It takes an id, not a CSS selector.
- `hosted` is true when the page comes from the server and false for the offline file. Test both kinds of behaviour if your code uses it.

## Rules with examples

**Change the project only inside `commit`.** It gives undo, autosave and rollback.

```js
// wrong: no undo, not saved
p.bpm = 90; render();
// right
commit(tr("Темп"), () => { p.bpm = 90; });
```

The third argument `true` means "do not re-render and do not stop playback". Use it for sliders.

**Escape every text that a user can type** (project, track, section, file names).

```js
`<b>${esc(t.name)}</b>`
```

**In `onclick` pass numbers, not names.** Handlers are strings, so quotes in a name would break them.

```js
btn(tr("Копія"), "cloneTrack(" + i + ")")
```

**Every visible text needs two languages.** Write `tr("Український текст")` and add the same key with the English text to `src/english.js`. For one-off text use `txt("Українською", "In English")`. `txt` is defined late (`session.js`), so use it only inside functions.

**New top-level names must be unique across all files.** A second `const` or `let` with the same name is a syntax error and the whole app shows a blank page. Check first with `where.mjs`.

**No network from UI code.** The offline page forbids all requests. In server mode use `localDesk.api(...)`.

## Adding a field to the project

Old projects do not have the new field, and the server rejects bad data. Change all of these:

1. Read it with a default everywhere: `p.newField ?? 0`.
2. `validate()` in `server/projects.ts`: allow `undefined`, check type and limits.
3. `fromJSON()` in `src/io.js`: check or drop bad values on import.
4. `tests/local.mjs`: save and read back a project with the field.

## Stop and ask the user when

- the change needs edits in more than 3 files in `src/`;
- you want to rename or remove a shared name;
- you want to change how saved projects look.
