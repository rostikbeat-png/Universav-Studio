---
name: verify
description: Build the studio and run every check with one command. Use after ANY change to src/, server/, web/, tests/ or build files, before saying a task is done, and when asked to test, check or debug (перевір, протестуй, чи працює, зламалось).
---

# Verify

Run from the repository root:

```
node .agents/skills/verify/scripts/verify.mjs
```

It rebuilds `dist/Studio.html`, checks build parity, runs the verifier's selected Node checks and attempts browser smoke. It is a safety check, not a claim that every test suite in `tests/` ran. Run the full 27-suite command separately, and in CI use explicit build/unit/server/browser jobs.

- `RESULT: all N checks green` means the checks in this verifier passed; it does not mean every repository suite passed.
- `FAIL` means your change broke something. Read the lines under `FAIL`, fix the cause, run again.
- `skip browser smoke` means Chrome was not found. Set `CHROME_PATH` to the Chrome program and run again. If you cannot, say in your answer that the browser was not checked.

## Rules

1. Run it once BEFORE your first edit. If it is already red, stop and tell the user.
2. Run it after every step, not only at the end.
3. Never make a check pass by deleting it, weakening an assert or adding `try/catch`. If a test is really outdated, explain why and ask.
4. In your answer, quote the `RESULT` line. Do not write "should work".

## Look at one thing in the browser

```
node .agents/skills/verify/scripts/smoke.mjs --eval "p.tracks.map(t=>t.name)"
node .agents/skills/verify/scripts/smoke.mjs --shot studio.png
node .agents/skills/verify/scripts/smoke.mjs --url http://localhost:8767/
```

`--eval` runs JavaScript in the open editor and prints the result. All legacy globals (`p`, `commit`, `render`) are available. `--url` checks a running server: use `localhost` for Docker and `127.0.0.1` for a server started without Docker. `--shot` saves a picture: open it and look at it after visual changes, then delete it.

What smoke checks: every main page, editor pane and some dialogs, both languages, undo, 390 px width, uncaught errors, external requests, and undefined names inside `onclick="..."`. What it does NOT check: sound, dragging, signed-in server screens. Check those with `--eval`, or say they were not checked.

## Tests that look green but check nothing

These files only export functions for `tests/browser.mjs`. Running them directly exits 0 and tests nothing:
`coproducer-ui`, `creation-workflow`, `free-engine-ui`, `handoff-browser`, `mastering-browser`, `online-browser`, `studio08`.

## Browser tests that verify does not run

These three contain a fixed Windows path to Chrome, so on Mac and Linux they fail at once with `ENOENT` or `Chrome installed`. That is not your fault. `npm test` runs them too, so on Mac and Linux it is red. Use `verify.mjs`.

| Test | State of version 0.18 when the path is fixed |
| --- | --- |
| `tests/sound-browser.mjs` | Passes. |
| `tests/audio-tools.mjs` | Passes. |
| `tests/browser.mjs` | On Mac it hangs after `PASS Keks hosted local handoff`: a test server waits for a connection that Chrome keeps open. After adding `closeAllConnections()` next to each of its four `close()` calls it passes to the end in about a minute. |

Fixing the path is step 0.3 in `ai-context/migration-plan.md`.
