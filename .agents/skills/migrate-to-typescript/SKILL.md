---
name: migrate-to-typescript
description: Convert one server file from .mjs to .ts, or move pure logic out of a legacy src/*.js file into a typed, tested .ts module. Use for TypeScript migration of server/ and of DSP, MIDI, music or validation code in src/ (тайпскрипт, типи, винести логіку, рефакторинг модуля).
---

# Move code to TypeScript

One file per task. Behaviour must stay the same. Do not fix, rename or "improve" anything on the way. If you find a bug, write it in your answer.

Node 24 runtime/direct `.ts` support is an optional development mode only until the exact Node/Docker runtime is verified. Do not assume that direct `.ts` is production-ready. Production server compile output and module strategy must be decided and tested before server rollout.

Do not mix direct `.ts` runtime and compiled server output in one deployment. The active deployment document must name exactly one server TypeScript mode.

Until that policy is approved, only types that can be erased are allowed: no `enum`, no `namespace`, no `private x` in constructor parameters.

Setup needed once: `npm i -D typescript @types/node`, a step `npm ci` before the build in `.github/workflows/ci.yml`, and `tsconfig.json` from `.agents/skills/migrate-ui-to-react/templates/tsconfig.json`. If `web/` does not exist yet, keep it in `include`, it does no harm.

## A. Server file

Order (files that import least go first):
`brief` → `action-protocol` → `projects` → `library` → `vst` → `oidc` → `oauth` → `free-providers` → `provider` → `sounds` → `ai` → `main`.

Do not convert `src/mix-plan.mjs`. The browser build includes it as plain text.

1. `git mv server/NAME.mjs server/NAME.ts`
2. Find every import of it: `git grep -n "NAME.mjs"`. Change the ending to `.ts` in `server/`, `tests/`, and `Dockerfile` if it is there. Imports must have the ending.
3. Add types to exported functions first, then to what `tsc` complains about. Import types with `import type`.
4. For data from outside (request body, AI answer, environment) use `unknown` and keep the existing runtime checks. A type does not check anything at run time.
5. Run the `verify` skill.

All server files are already converted, see phase 2 of the plan. A new server file starts as `.ts`.

Do not make `tsconfig.json` stricter (for example `noUncheckedIndexedAccess`): sound code would get hundreds of false errors. Do not make it weaker either.

Not allowed: `any`, `@ts-ignore`, `as` to silence an error in security code. If one error takes more than 3 attempts, leave a precise `// TODO(ts): reason` with `unknown`, and mention it in your answer.

## B. Pure logic from src/*.js

Good candidates do not use `$`, `document`, `documentStore`, `refreshProject`, `commit` or `tr`. See `src/separate-signal.ts` and the modules in `src/core/` for examples.

1. Check the function: `node .agents/skills/edit-legacy-ui/scripts/where.mjs --module separate`. Everything it uses must be passed as a parameter or move with it.
2. Create `src/separate-signal.ts`, move the function there and put `export` before it. Keep the same name. Add types.
3. Keep the module pure. Import other pure modules as needed.
4. Import the function at the call site. Use `src/offline-core.ts` for shared core exports. Vite resolves the dependency graph from `src/main.js`.
5. Add `tests/separate-signal.mjs`: import the function from `../src/separate-signal.ts`, check real numbers, print a line that starts with `PASS`. The `verify` skill finds the file by itself.
6. Run the `verify` skill.

`where.mjs` follows module exports. Use `git grep` for local names.

## Done when

- `verify` is green and `typecheck` is in its output;
- `git diff` shows only the move, types and import endings.
