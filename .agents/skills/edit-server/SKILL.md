---
name: edit-server
description: Change the Node server in server/ (HTTP routes, accounts, projects, SQLite, OAuth, AI providers) without breaking its security rules. Use for any edit in server/, new API route, new table or AI provider change (сервер, API, база, логін, авторизація, провайдер ШІ).
---

# Edit the server

The server has no framework and no dependencies. `server/main.ts` contains `studio()`, which creates the server, and `handle()`, which routes requests. The order of checks inside `handle()` is the security model. Do not reorder it.

| File | Job |
| --- | --- |
| `main.mjs` | Routes, sessions, password sign-in, start-up |
| `projects.mjs` | `check()`, project validation, create/read/update/delete |
| `library.mjs` | Trash, sharing, dashboard |
| `audio.ts` | Audio of projects in parts, removal of parts that nobody uses |
| `backup.ts`, `restore.ts` | Daily copies of the database in a worker thread, the command that puts one back |
| `failures.ts` | One line in the log for every status 500 and every failed sign-in with Google. Never add the text of an error to it |
| `oauth.mjs`, `oidc.mjs` | Google and Apple sign-in |
| `ai.mjs` | Quotas, consent, AI routes |
| `provider.mjs`, `free-providers.mjs` | Calls to AI services |
| `action-protocol.mjs`, `brief.mjs` | What AI may ask and answer |
| `sounds.mjs` | Online sound catalogues |
| `vst.mjs`, `render_vst.py` | VST3 on Windows only |

## Rules

1. Reject bad input with `check(condition, status, 'Повідомлення українською')`. The message is shown to the user. Never put keys, paths or SQL in it.
2. New routes that need a signed-in user go AFTER the line `check(session(),401,...)`.
3. After every `await` in a route, check the session again: `check(session()?.id===id,401)`. The user may have signed out meanwhile.
4. Every SQL query about user data has `owner=?`. For shared projects use `accessible(db,user,id)`.
5. SQL values always go through `?`. Never build SQL from strings.
6. Several writes that belong together go inside `BEGIN IMMEDIATE` ... `COMMIT`, with `ROLLBACK` on error. The end of `handle()` already does this for project and library routes.
7. Limit the size of everything that comes from outside. Use `json(req, limit)` for bodies.
8. Only `/api/health` is answered before the `Host` check. It must never show anything about users, settings or files.
9. Keep the checks of `Host` and `Origin`, cookie flags and `redirect:'error'`. If one of them blocks you, the request is wrong, not the check.
10. Never add automatic fallback to a paid AI model. Missing settings must switch AI off.
11. Do not add npm packages to the server without asking.

## New route: steps

1. Write the test first in `tests/local.mjs`. Test success, no session (401), another user's data (404) and bad input (400).
2. Add the route in `handle()` after the session check.
3. Put logic in the module from the table, not in `main.mjs`.
4. Run the `verify` skill.

## New free AI engine: steps

1. Read the service's own documentation: a free plan without a card, strict JSON schema output, the exact model ids.
2. Add one entry to `freeEngines` in `src/mix-plan.mjs`. The comment there names the settings the server will read. The server, the limits and the model list follow the entry. A service whose API is not OpenAI-compatible also needs an adapter in `server/free-providers.ts`.
3. Add the names of the settings, without values, to `.env.example` and to `.agents/skills/dockerize/templates/env.example`.
4. Run `tests/free-catalogue.mjs` and `tests/engine-groups.mjs`.

Limits and consent of an AI task are in `aiTasks` in the same file. `levelOf()` in `server/ai.ts` decides which level of models an account may use.

## Database

Tables are created with `CREATE TABLE IF NOT EXISTS` when the server starts. There is no migration system, so an existing database never gets a new column from a changed `CREATE TABLE`. Prefer a new table. If you must add a column, ask the user first.

Never open, copy, change or delete a real `*.sqlite` file. Tests create their own temporary database.

## Tests must not touch the network

`studio()` takes fakes: `provider` for AI, `soundFetch` for sounds, `clock` for time. See `tests/ai.mjs` and `tests/sound-api.mjs`. Never call real AI services from a test and never ask the user for a key.
