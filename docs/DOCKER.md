# Docker development and server deployment

Docker is optional. Universal Studio remains runnable directly on Windows without Docker.

## Start

```sh
docker compose up --build
```

Open `http://localhost:8767/`.

## Environment

- `STUDIO_PORT`: published host port (default `8767`).
- `STUDIO_LOCAL_ORIGIN`: local HTTP origin accepted by the server (default `http://localhost:8767`).
- `STUDIO_DB_PATH`: database path inside the container (`/data/studio-local.sqlite` in Compose).
- `STUDIO_AI_PROVIDER`, `STUDIO_HTTPS_ORIGIN`, and provider-specific variables may be supplied by the operator.
- Do not put secrets in `compose.yaml`, Dockerfile, git or images.

## Volumes

`studio-data:/data` persists the SQLite database. Back up this volume separately and never ship a canonical user database with an image.

## Health

Compose and the image provide a `/api/health` healthcheck. Docker should not be used as the only availability mechanism for desktop/offline use.

## Limits

The Docker image is for reproducible server development and optional server deployment. The offline `dist/Studio.html` experience does not require Docker.
