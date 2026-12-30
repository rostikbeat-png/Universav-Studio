---
name: migrate-ui-to-react
description: Move one panel, dialog or page of the legacy UI from HTML strings to a React + TypeScript component that lives inside the old app. Use for the first React setup and for every following panel (реакт, компонент, фреймворк, перенести панель, міграція інтерфейсу).
---

# Move one piece of UI to React

The studio uses React islands with an imported API in `web/studio.ts` and a shared view store.

The old app keeps running all the time. We replace one piece at a time. Never rewrite the whole UI and never start a second app.

How it works: legacy code writes a tag such as `<studio-export-dialog></studio-export-dialog>` in its HTML string. The browser creates the element, and the element mounts a React component. When the host is removed, the component unmounts by itself.

One piece = one task = one commit. The order of pieces is in `ai-context/migration-plan.md`, phase 4.

## Setup

`src/main.js` imports `web/main.tsx` before startup. Use the existing `web/island.tsx`, `web/studio.ts` and `src/actions/` modules. Templates for the previous global bridge are historical. The workspace and edit publication already notify the view store.

In this islands phase `Dockerfile` does not change: it copies the host-built `dist/Studio.html`. Docker building the bundle itself is a separate Docker/CI decision (multi-stage or build-context artifact) and must be documented before implementation.

## Every piece: steps

1. Look at what the old code needs and gives:
   ```
   node .agents/skills/edit-legacy-ui/scripts/where.mjs exportsPanel
   ```
2. Take a picture of the old look with `smoke.mjs --shot before.png` (see the `verify` skill; `--eval "exportsPanel()"` opens the dialog first).
3. Create `web/islands/ExportDialog.tsx`:
   ```tsx
   import { studio, useStudioSelector } from '../studio';

   export function ExportDialog() {
     const project = useStudioSelector(view => view.project, view => view.rev);
     if (!project) return null;
     return (
       <>
         <button className="primary" onClick={() => studio.actions.renderFile(-1)}>{studio.tr('Мікс WAV')}</button>
         <ul>
           {project.tracks.map((track, index) => <li key={index}>{track.name}</li>)}
         </ul>
       </>
     );
   }
   ```
4. Register it in `web/main.tsx`: `defineIsland('studio-export-dialog', ExportDialog);`
5. If the component must call a legacy function, add it in two places. Do not use `window.anything` in components.
   ```js
   // src/actions/ in the relevant action group. Errors must reach fail(), it shows them to the user.
   renderFile: index => renderFile(index).catch(fail),
   ```
   ```ts
   // web/studio.ts, inside the existing actions interface
   actions: { renderFile(index: number): void };
   ```
6. In the legacy function replace the HTML string with the tag:
   ```js
   function exportsPanel() { modal(tr("Експорт"), "<studio-export-dialog></studio-export-dialog>"); }
   ```
7. Delete the old HTML and helper functions that nobody uses any more. Check each with `where.mjs`.
8. Run `verify`. Take a second picture and compare it with the first. Delete both pictures.

## Rules

- **Change the project only with `studio.commit(label, project => { ... }, keep)`.** Pass `true` as `keep` for sliders and small edits: no full re-render.
- **`project` is one object that changes in place.** `===` never sees a change. No `React.memo` (the only exception is `StudioIcon`, which gets just a name and a size), no `project` in `useMemo` or `useEffect` lists, no React Compiler.
- **Local state is lost when the host unmounts.** The timeline, transport and most editor panes persist through edits. Their inputs and effects must follow each refresh. Keep durable fields in the appropriate store.
- **Add snapshot fields to `getViewSnapshot()` in `src/view-store.js` and the type in `web/studio.ts`.** Call `notifyViews()` for changes outside normal refreshes.
- **Text:** `studio.tr("Український текст")`, with the English text in `src/english.js`. React escapes text by itself: no `esc()`, no `dangerouslySetInnerHTML`.
- **Style:** reuse the existing CSS classes from `src/*.css`. No CSS framework, no component library. Do not import CSS from components: the build does not include it.
- **The offline page allows no network requests and no extra files.** No CDN, no web fonts, no lazy `import()`.
- **Do not move sound to React.** Audio code stays outside components. A component only calls it through `actions`.
- **Keep `id` and class names that other legacy code or tests look for.** Check: `git grep -n "exportId" src tests`.

## Stop and ask the user when

- the piece needs more than about 6 new `actions`: it is too big, propose smaller pieces;
- the piece is the timeline (`arrange`), the piano roll (`roll.js`) or the workspace update controller (`workspace.js`) itself. They come last.
