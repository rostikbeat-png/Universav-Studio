# Docker development and server deployment

Docker is optional. Universal Studio remains runnable directly on Windows without Docker.

## Start

Use Compose 2.24 or newer for optional env_file support. Rebuild the standalone HTML before building the image. A separate Node 24 build stage compiles the ESM server using the npm lockfile. See [server compilation policy](SERVER-BUILD.md) for the TypeScript transition.

```sh
npm ci
npm run build
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
node .agents/skills/verify/scripts/smoke.mjs --url http://localhost:8767/
```

Open `http://localhost:8767/`. The published port binds to IPv4 loopback. Keep the same Compose project name to reuse the existing volume. Use `docker compose down` to stop without deleting data.

## Environment

- `STUDIO_PORT`: published host port (default `8767`).
- `STUDIO_LOCAL_ORIGIN`: local HTTP origin accepted by the server (defaults to localhost with the published port). Update an explicit origin when changing the port.
- `STUDIO_DB_PATH`: database path inside the container (`/data/studio-local.sqlite` in Compose).
- `STUDIO_BACKUP_DIR`: full path of a folder on this computer for copies of the database (default `./backups`). Compose mounts its subfolder `docker` as `/backups`.
- `STUDIO_AI_PROVIDER`, `STUDIO_HTTPS_ORIGIN`, and provider-specific variables may be supplied by the operator.
- Do not put secrets in `compose.yaml`, Dockerfile, git or images.
- The optional local .env file is passed to the container. Use the template for setting names. Keep unrelated credentials out of this file.
- For host Ollama, set `STUDIO_AI_HOST=host.docker.internal` and configure the Ollama provider and port. Other host overrides fall back to 127.0.0.1 inside the container.

## Volumes

`studio-data:/data` persists the SQLite database. Never ship a canonical user database with an image.

The server copies the database to the folder for copies once a day and before the first start of another version. See [BACKUP.md](BACKUP.md) for the log lines and the restore command. On Linux the folder must belong to the user of the container: `mkdir -p backups/docker && sudo chown 1000 backups/docker`.

The image now runs as node. For an existing root-owned volume, stop the old service and make a backup before switching. If the volume is dedicated to Studio and needs a one-time ownership change, run the following while the service is stopped.

```sh
docker compose build
docker compose run --rm --no-deps --user root --cap-add CHOWN --cap-add DAC_OVERRIDE studio-server chown -R node:node /data
```

Start normally and check an existing account. New volumes need no ownership migration.

## Health

Compose and the image provide a `/api/health` healthcheck. Docker should not be used as the only availability mechanism for desktop/offline use.

## Limits

The Docker image is for reproducible server development and optional server deployment. The offline `dist/Studio.html` experience does not require Docker.
