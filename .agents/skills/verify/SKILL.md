---
name: verify
description: Build the studio and run every check with one command. Use after ANY change to src/, server/, web/, tests/ or build files, before saying a task is done, and when asked to test, check or debug (перевір, протестуй, чи працює, зламалось).
---

# Verify

Run from the repository root:

```
node .agents/skills/verify/scripts/verify.mjs
```

It rebuilds `dist/Studio.html` twice (directly and through `build.py`, which calls the same Vite config) and compares the bytes, runs the type check, the Node tests and a browser smoke. It is a safety check, not every suite. The others are `npm run test:unit`, `test:server`, `test:browser` and `test:audio`. CI runs each of them as a separate job.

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

`--eval` runs JavaScript in the open editor and prints the result. The disposable offline test page provides helpers such as `p`, `commit` and `refreshProject`. The unmodified production page has no such globals. `--url` checks a running server: use `localhost` for Docker and `127.0.0.1` for a server started without Docker. `--shot` saves a picture: open it and look at it after visual changes, then delete it.

What smoke checks: every main page, editor pane and some dialogs, the English interface and the hidden Ukrainian one, undo, 390 px width, uncaught errors, external requests, and undefined names inside `onclick="..."`. What it does NOT check: sound, dragging, signed-in server screens. Check those with `--eval`, or say they were not checked.

## Tests that look green but check nothing

These files only export functions for other tests. Running them directly exits 0 and tests nothing:
`chat-page`, `coproducer-ui`, `creation-workflow`, `dialogs-browser`, `free-engine-ui`, `mastering-browser`, `online-browser`, `studio08`, `timeline-browser`.

## Browser tests that verify does not run

`tests/browser.mjs`, `tests/chat-browser.mjs`, `tests/beat-browser.mjs`, `tests/editor-browser.mjs`, `tests/saving-browser.mjs`, `tests/speed-browser.mjs`, `tests/audio-tools.mjs`, `tests/sound-browser.mjs`, `tests/timing-browser.mjs`, `tests/play-browser.mjs`, `tests/mix-browser.mjs`, `tests/limiter-browser.mjs` and `tests/automation-browser.mjs` need Chrome and take longer. Run them with `npm run test:browser` and `npm run test:audio`. They find Chrome through `tests/chrome.mjs`. If they do not, set `CHROME_PATH`. `verify` runs `speed-browser.mjs` and `timing-browser.mjs` alone after the other tests, because they measure real time. `npm run test:speed` measures time: run it again on its own if it fails while other programs are busy.
