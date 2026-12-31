---
name: dockerize
description: Run, fix or extend the Docker setup of the studio server (Dockerfile, compose.yaml, .env, volumes, Google sign-in and Ollama from a container), move an existing database into Docker, and retire the Windows scripts in legacy/ (докер, контейнер, compose, замінити скрипти, запуск).
---

# Docker for the studio server

Docker files exist since version 0.18. The files in the repository root are the source of truth. `.agents/skills/dockerize/templates/` keeps the first corrected version: do NOT copy it over the root files, its Dockerfile starts `server/main.mjs`, which no longer exists.

What stays outside Docker:
- `dist/Studio.html`: the offline version. One file, opens in a browser, needs no server.
- VST3: plugins are Windows programs and cannot run in a Linux container.
- Ollama: runs on the host. The container connects to it.

## Everyday use

```
docker compose up -d --build --wait
node .agents/skills/verify/scripts/smoke.mjs --url http://localhost:8767/
docker compose down
```

Open exactly `http://localhost:8767/`. After a change in `src/` or `web/` run `npm run build` first.

NEVER run `docker compose down -v` or `docker volume rm`. They delete all accounts and projects. Do not rename the service, the volume, the project folder or the database file: Docker would then start with an empty database.

The server copies its database to `backups/docker` once a day and before the first start of another version. How to restore a copy: `docs/BACKUP.md`. Only do it when the user asks.

## Step 1. Gaps of the first version: closed

Done in the code: the port is published on loopback only, `.env` reaches the container, `STUDIO_AI_HOST` allows Ollama on the host (fixed list of names, keep it fixed), the server closes on SIGTERM, the process is not root. The `docker` job in CI checks loopback, the non-root user, persistent storage and the sign-in page. It does not check `.env`, Ollama or SIGTERM.

If LAN/public exposure is requested, the owner must explicitly change port binding and review origin/TLS/auth configuration.

**Existing volume from the first version.** The old container wrote its data as root. Give the files to the new user, once. This does not change the data:

```
docker compose build
docker compose down
docker compose run --rm --no-deps --user root --cap-add CHOWN studio-server chown -R node:node /data
```

Then start it as in "Everyday use". Expected: `PASS browser smoke`, status `healthy` in `docker compose ps`, and old accounts can sign in.

## Problems

| You see | Reason and fix |
| --- | --- |
| `port is already allocated` | The studio already runs somewhere. Ask the user to close it. |
| 403 on every page | The address is not the one in `STUDIO_LOCAL_ORIGIN`. By default `127.0.0.1` is refused and `localhost` works. With another `STUDIO_PORT` also set `STUDIO_LOCAL_ORIGIN=http://localhost:<port>` in `.env`. |
| The page opens, but sign-in gives 500 `Помилка локального сервера` | The database belongs to root. The ownership change in step 1 was skipped. |
| `Cannot find module ... mix-plan.mjs` | The Dockerfile lost the `COPY src/mix-plan.mjs` line. |
| Google button is off | `GOOGLE_CALLBACK` must be `STUDIO_LOCAL_ORIGIN` + `/api/auth/google/callback`, letter for letter. |
| Google shows `redirect_uri_mismatch` | This address is not registered in Google Cloud. The old version registered `http://127.0.0.1:8767/...`. The user either adds the new address there or sets `STUDIO_LOCAL_ORIGIN=http://127.0.0.1:8767`. |
| Ollama has no models | Set `STUDIO_AI_HOST=host.docker.internal` in `.env`. On Linux, Ollama on the host must also listen on more than `127.0.0.1`. |
| UI changes are not visible | Run `npm run build`, then `docker compose up -d --build --wait`. |

## Move an existing Windows database (only when the user asks)

The user must close the old server first. Keep the original files. Run in the repository root. Replace `/path/to/folder` with the folder that contains `studio-local.sqlite`:

```
docker compose build
docker compose down
docker compose run --rm --no-deps --user root --cap-add CHOWN --cap-add DAC_OVERRIDE -v "/path/to/folder:/from:ro" studio-server sh -c "test ! -e /data/studio-local.sqlite && cp /from/studio-local.sqlite* /data/ && chown node:node /data/* && echo copied"
```

The `*` matters: new data can be in the `-wal` file next to the database. If it does not print `copied`, the volume already has a database. Stop and ask the user which one to keep.

## Retire scripts in legacy/

Delete a script only after its replacement works and the user agrees.

| Script | Replacement |
| --- | --- |
| `Start-Local.cmd` | `docker compose up -d --build --wait` |
| `Start-Free-Local.*`, `Load-Free-Keys.ps1`, `Configure-Free-Engines.*` | `.env` made from `.env.example` |
| `Start-Google.cmd`, `Start-Google-Free.ps1` | `.env` with the Google values |
| `Start.cmd` | Keep, or open `dist/Studio.html` directly |
| `Start-VST3.cmd` | No replacement. Keep it, and `Start-Local.cmd` which it calls, while VST3 is needed. |

The old scripts keep keys encrypted on the user's Windows account. The USER copies keys into `.env`. You must not read, print or ask for keys. After deleting scripts, update `docs/DOCKER.md`, `docs/README-UA.md`, `docs/README.md` and `ai-context/legacy-executables.md`.
