# Universal Studio: instructions for AI agents

Browser music studio (DAW). Two ways to run it from the same code:
- **Offline:** `dist/Studio.html`, one file, opens without a server, data in the browser.
- **Server:** `server/main.ts`, accounts and projects in SQLite. Address in Docker: `http://localhost:8767/`. Without Docker: `http://127.0.0.1:8767/`.

The project is being moved step by step from Windows scripts to Docker and from plain JavaScript to TypeScript and React. The old app must work after every step.

## Before you start

1. Find your task in the table and open that skill file. Follow it step by step.
2. Run `node .agents/skills/verify/scripts/verify.mjs`. It must be green before your first edit.
3. Do one step, run it again, then do the next step.

| Task | Read |
| --- | --- |
| Check that everything works | `.agents/skills/verify/SKILL.md` |
| Change the interface, fix a UI bug | `.agents/skills/edit-legacy-ui/SKILL.md` |
| Change the server, API, accounts, AI providers | `.agents/skills/edit-server/SKILL.md` |
| Docker, starting the server, replacing scripts | `.agents/skills/dockerize/SKILL.md` |
| Convert a file to TypeScript, extract logic | `.agents/skills/migrate-to-typescript/SKILL.md` |
| Move a panel or dialog to React | `.agents/skills/migrate-ui-to-react/SKILL.md` |
| What to do next in the migration | `ai-context/migration-plan.md` |
| Where things are and why | `ai-context/architecture.md` |

## Rules that always apply

1. Never edit `dist/Studio.html` by hand. Edit `src/` and run `npm run build`.
2. Never read, print, copy or commit secrets, `.env` files or real `*.sqlite` databases.
3. Never delete user data. No `docker compose down -v`, no `docker volume rm`, no `git clean`.
4. Never weaken a security check or a test to make something pass.
5. The interface is English only (owner, 31 December 2026). Ukrainian is switched off, not deleted: `data-ukrainian` on `<html>` brings it back, and tests still use it. So write every text as `tr("Ukrainian")` with an entry in `src/english.js`; `tests/english-browser.mjs` finds the missing ones. The AI producer still understands Ukrainian requests. Old saved projects must work.
6. Do only the task you were given. Write other problems you notice in your answer.
7. Dependencies named explicitly by the active migration skill are allowed for that named migration step; otherwise ask before adding a dependency.
8. If the same thing fails three times, stop. Say what you tried and show the error.
9. Commit or push only when the user asks.

## How to finish

Answer in the user's language. Say what changed, quote the `RESULT` line from verify, and name what you did not check (for example sound or real sign-in).
