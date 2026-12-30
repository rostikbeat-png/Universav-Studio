---
name: edit-legacy-ui
description: Safely change the current browser UI in src/*.js and src/*.css (plain JavaScript, ES modules, HTML strings). Use for any bug fix or feature in src/ that is not a migration to React (інтерфейс, кнопка, панель, стилі, переклад, виправити баг).
---

# Edit the legacy UI

`vite.offline.config.mjs` bundles the imports of `src/main.js` into one private script. Use explicit imports and keep calls across cycles inside handlers.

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

- Import `documentStore`, `editorSelection` and `editorNavigation` from `src/state.js`. Read `documentStore.project` at use time, `editorSelection.track` for the selected track and `editorNavigation.bar`, `.tab` and `.pane` for navigation.
- Use `refreshViewport()` for zoom or picked notes, `refreshSelection()` for a new track or bar, and `refreshProject()` for structural changes. These functions live in `src/workspace.js`. A regular commit already refreshes the project.
- `$('name')` is `document.getElementById('name')`. It takes an id, not a CSS selector.
- `hosted` is true when the page comes from the server and false for the offline file. Test both kinds of behaviour if your code uses it.

## Rules with examples

**Change the project only inside `commit`.** It gives undo, autosave and rollback.

```js
// wrong: no undo, not saved
documentStore.project.bpm = 90; refreshProject();
// right
commit(tr("Темп"), () => { documentStore.project.bpm = 90; });
```

The third argument `true` means "do not re-render and do not stop playback". Use it for sliders.

**Escape every text that a user can type** (project, track, section, file names).

```js
`<b>${esc(t.name)}</b>`
```

**Attach event handlers as functions.** Use a closure such as `button.onclick = () => cloneTrack(i)`. Inline handler strings cannot see module bindings.

**Every visible text needs two languages.** Write `tr("Український текст")` and add the same key with the English text to `src/english.js`. For one-off text use `txt("Українською", "In English")`. `txt` is defined late (`session.js`), so use it only inside functions.

**Check exported names and their consumers with `where.mjs`.** Use `git grep` to find local names.

**No network from UI code.** The offline page forbids all requests. In server mode use `localDesk.api(...)`.

## Adding a field to the project

Old projects do not have the new field, and the server rejects bad data. Change all of these:

1. Read it with a default everywhere: `documentStore.project.newField ?? 0`.
2. `validate()` in `server/projects.ts`: allow `undefined`, check type and limits.
3. `fromJSON()` in `src/io.js`: check or drop bad values on import.
4. `tests/local.mjs`: save and read back a project with the field.

## Stop and ask the user when

- the change needs edits in more than 3 files in `src/`;
- you want to rename or remove a shared name;
- you want to change how saved projects look.
