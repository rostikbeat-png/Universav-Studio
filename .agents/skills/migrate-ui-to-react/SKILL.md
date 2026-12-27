---
name: migrate-ui-to-react
description: Move one panel, dialog or page of the legacy UI from HTML strings to a React + TypeScript component that lives inside the old app. Use for the first React setup and for every following panel (реакт, компонент, фреймворк, перенести панель, міграція інтерфейсу).
---

# Move one piece of UI to React

This skill describes a temporary islands bridge, not the final UI architecture. It may be used for incremental migration; removal of legacy `render()`, bridge and global names is a separate final architecture step.

The old app keeps running all the time. We replace one piece at a time. Never rewrite the whole UI and never start a second app.

How it works: legacy code writes a tag such as `<studio-export-dialog></studio-export-dialog>` in its HTML string. The browser creates the element, and the element mounts a React component. When legacy `render()` throws the HTML away, the component unmounts by itself.

One piece = one task = one commit. The order of pieces is in `ai-context/migration-plan.md`, phase 4.

## First time only: setup

Skip this part if the folder `web/` exists.

1. Install:
   ```
   npm i -D vite @vitejs/plugin-react typescript react react-dom @types/react @types/react-dom @types/node
   ```
   Commit `package.json` and `package-lock.json`. In `.github/workflows/ci.yml` add a step `npm ci` before `node build.mjs`.
2. Copy from `.agents/skills/migrate-ui-to-react/templates/`:
   `bridge.js` → `src/bridge.js`, `bridge.ts` → `web/bridge.ts`, `island.tsx` → `web/island.tsx`, `main.tsx` → `web/main.tsx`, `tsconfig.json` → `tsconfig.json` (if it is not there yet).
3. Edit `build.mjs`:
   - after the first import add
     ```js
     import { fileURLToPath } from 'node:url';
     import { build } from 'vite';
     import react from '@vitejs/plugin-react';
     ```
   - in the `modules` list put `bridge` right before `account`. `account` starts the app, so it must stay last.
   - before `const parts = [` add
     ```js
     const bundle = await build({
       configFile:false, logLevel:'warn', plugins:[react()], define:{'process.env.NODE_ENV':'"production"'},
       build:{write:false, lib:{entry:fileURLToPath(file('web/main.tsx')),formats:['iife'],name:'studioWeb'}},
     });
     // React contains the text "<script>". Tests find the legacy code by that text, so hide it.
     const web = [bundle].flat()[0].output[0].code
       .replaceAll('</script','<\\/script').replaceAll('<script>','\\x3cscript>');
     ```
   - replace the line `'</script></body></html>'` with
     ```js
     '</script><script data-web>'+web+'</script></body></html>'
     ```
4. Tell React about changes. Add `studioBridge.notify();` in two places:
   - `src/desktop.js`, function `render()`: as the last line;
   - `src/io.js`, function `commit()`: in the `else` branch, right after `updateUndo();`.
5. Run the `verify` skill. The app must look the same as before.

In this islands phase `Dockerfile` does not change: it copies the host-built `dist/Studio.html`. Docker building the bundle itself is a separate Docker/CI decision (multi-stage or build-context artifact) and must be documented before implementation.

## Every piece: steps

1. Look at what the old code needs and gives:
   ```
   node .agents/skills/edit-legacy-ui/scripts/where.mjs exportsPanel
   ```
2. Take a picture of the old look with `smoke.mjs --shot before.png` (see the `verify` skill; `--eval "exportsPanel()"` opens the dialog first).
3. Create `web/islands/ExportDialog.tsx`:
   ```tsx
   import { bridge, useStudio } from '../bridge';

   export function ExportDialog() {
     const { project } = useStudio();
     return (
       <>
         <button className="primary" onClick={() => bridge.actions.renderFile(-1)}>{bridge.tr('Мікс WAV')}</button>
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
   // src/bridge.js, inside actions. Errors must reach fail(), it shows them to the user.
   renderFile: index => renderFile(index).catch(fail),
   ```
   ```ts
   // web/bridge.ts, instead of  actions: Record<string, never>;
   actions: { renderFile(index: number): void };
   ```
6. In the legacy function replace the HTML string with the tag:
   ```js
   function exportsPanel() { modal(tr("Експорт"), "<studio-export-dialog></studio-export-dialog>"); }
   ```
7. Delete the old HTML and helper functions that nobody uses any more. Check each with `where.mjs`.
8. Run `verify`. Take a second picture and compare it with the first. Delete both pictures.

## Rules

- **Change the project only with `bridge.commit(label, project => { ... }, keep)`.** Pass `true` as `keep` for sliders and small edits: no full re-render.
- **`project` is one object that changes in place.** `===` never sees a change. No `React.memo`, no `project` in `useMemo` or `useEffect` lists, no React Compiler.
- **Local state is lost on every legacy `render()`,** because the element is created again. `useState` is fine for a dialog. For anything that must survive, keep the value in legacy state and add it to the snapshot.
- **A new snapshot field needs three things:** `read()` in `src/bridge.js`, the type in `web/bridge.ts`, and a `studioBridge.notify()` where legacy code changes it without `render()`.
- **Text:** `bridge.tr("Український текст")`, with the English text in `src/english.js`. React escapes text by itself: no `esc()`, no `dangerouslySetInnerHTML`.
- **Style:** reuse the existing CSS classes from `src/*.css`. No CSS framework, no component library. Do not import CSS from components: the build does not include it.
- **The offline page allows no network requests and no extra files.** No CDN, no web fonts, no lazy `import()`.
- **Do not move sound to React.** Audio code stays outside components. A component only calls it through `actions`.
- **Keep `id` and class names that other legacy code or tests look for.** Check: `git grep -n "exportId" src tests`.

## Stop and ask the user when

- the piece needs more than about 6 new `actions`: it is too big, propose smaller pieces;
- the piece is the timeline (`arrange`), the piano roll (`roll.js`) or `render()` itself. They come last.
