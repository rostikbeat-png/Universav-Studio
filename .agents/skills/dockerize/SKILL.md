---
name: dockerize
description: Run, fix or extend the Docker setup of the studio server (Dockerfile, compose.yaml, .env, volumes, Google sign-in and Ollama from a container), move an existing database into Docker, and retire the Windows scripts in legacy/ (докер, контейнер, compose, замінити скрипти, запуск).
---

# Docker for the studio server

Docker files exist since version 0.18. They start and pass the health check, but have the gaps listed in step 1. The corrected files are in `.agents/skills/dockerize/templates/`. They were tested with the real server.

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

Open exactly `http://localhost:8767/`. After a change in `src/` run `node build.mjs` first.

NEVER run `docker compose down -v` or `docker volume rm`. They delete all accounts and projects. Do not rename the service, the volume, the project folder or the database file: Docker would then start with an empty database.

## Step 1. Close the gaps (once)

Check: if `compose.yaml` contains loopback binding such as `"127.0.0.1:${STUDIO_PORT`, this step is done for the local-only default.

| Gap in the first version | Result |
| --- | --- |
| Port is published on all network interfaces | LAN/public exposure is an explicit opt-in; default Compose keeps loopback binding |
| Google and AI keys are not passed to the container | Google sign-in and external AI cannot work |
| `127.0.0.1` for Ollama means the container itself | Ollama is never found |
| Server does not react to the stop signal | `docker compose stop` waits 10 seconds and kills it |
| Server runs as root | Unnecessary rights |

**1a. `server/main.mjs`**, near the end. Before the line `  server.listen(8767,process.env.STUDIO_HOST || '127.0.0.1',()=>{` add:

```js
  // Close SQLite properly when Docker or Ctrl+C stops the server.
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{server.close();server.closeAllConnections();});
```

**1b. `server/provider.mjs`**, four replacements:

| Find | Replace with |
| --- | --- |
| `function native(port,path,signal,payload) {` | `const aiHosts=['127.0.0.1','host.docker.internal'];`<br>`const aiHost=env=>aiHosts.includes(env.STUDIO_AI_HOST)?env.STUDIO_AI_HOST:'127.0.0.1';`<br>`function native(host,port,path,signal,payload) {` |
| `request({hostname:'127.0.0.1',port,path` | `request({hostname:host,port,path` |
| `native(port,'/api/tags'` | `native(aiHost(env),port,'/api/tags'` |
| `native(port,'/api/chat'` | `native(aiHost(env),port,'/api/chat'` |

Keep the fixed list of hosts. Do not accept any host name from the environment.

**1c.** Run the `verify` skill. It must be green.

**1d.** Copy `templates/Dockerfile` and `templates/compose.yaml` over the old files, and `templates/env.example` to `.env.example`. Add the line `.env` to `.dockerignore` and to `.gitignore` (step 0.1 of `ai-context/migration-plan.md`).

The templates in this directory are loopback-first. If LAN/public exposure is requested, the owner must explicitly change port binding and review origin/TLS/auth configuration; do not call loopback Docker “network exposed”.

**1e.** The old container wrote its data as root. Give the files to the new user, once. This does not change the data:

```
docker compose build
docker compose down
docker compose run --rm --no-deps --user root --cap-add CHOWN studio-server chown -R node:node /data
```

**1f.** Start it as in "Everyday use". Expected: `PASS browser smoke`, status `healthy` in `docker compose ps`, and old accounts can sign in.

## Problems

| You see | Reason and fix |
| --- | --- |
| `port is already allocated` | The studio already runs somewhere. Ask the user to close it. |
| 403 on every page | The address is not the one in `STUDIO_LOCAL_ORIGIN`. By default `127.0.0.1` is refused and `localhost` works. With another `STUDIO_PORT` also set `STUDIO_LOCAL_ORIGIN=http://localhost:<port>` in `.env`. |
| The page opens, but sign-in gives 500 `Помилка локального сервера` | The database belongs to root. Step 1e was skipped. |
| `Cannot find module ... mix-plan.mjs` | The Dockerfile lost the `COPY src/mix-plan.mjs` line. |
| Google button is off | `GOOGLE_CALLBACK` must be `STUDIO_LOCAL_ORIGIN` + `/api/auth/google/callback`, letter for letter. |
| Google shows `redirect_uri_mismatch` | This address is not registered in Google Cloud. The old version registered `http://127.0.0.1:8767/...`. The user either adds the new address there or sets `STUDIO_LOCAL_ORIGIN=http://127.0.0.1:8767`. |
| Ollama has no models | Set `STUDIO_AI_HOST=host.docker.internal` in `.env`. On Linux, Ollama on the host must also listen on more than `127.0.0.1`. |
| UI changes are not visible | Run `node build.mjs`, then `docker compose up -d --build --wait`. |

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
