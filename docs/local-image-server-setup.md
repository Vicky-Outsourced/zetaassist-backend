# Local Image Server (`imgproxy`) Setup Guide

> **Updated:** ZetaAssist now uses a **shared root storage directory** at `d:\Projects\ZetaAssist\storage\public` (shared by `admin/`, `backend/`, and `imgproxy`). See [`storage/SETUP.md`](../../storage/SETUP.md) for the complete guide, including running `imgproxy` from `storage/imgproxy` and configuring a custom domain URL.

ZetaAssist uses [`imgproxy`](https://imgproxy.net/) (`darthsim/imgproxy:v3`) to serve and optimize public images from the shared root `storage/public` directory.

> **Fallback behavior:** If `IMGPROXY_BASE_URL` is unset in `backend/.env`, `ImgproxyAdapter` (`backend/src/integrations/images/imgproxy.adapter.ts`) automatically falls back to returning `/storage/public/<storageKey>` without failing requests.

---

## Option 1: Setup With Docker (Recommended)

### Prerequisites
- Docker Desktop (Windows/macOS) or Docker Engine + Docker Compose v2 (Linux)

### Steps

1. **Create the public storage folder** (if it does not exist):
   ```powershell
   # Windows PowerShell
   New-Item -ItemType Directory -Force -Path d:\Projects\ZetaAssist\backend\storage\public
   ```
   ```bash
   # macOS / Linux
   mkdir -p backend/storage/public
   ```

2. **Start only `imgproxy`** (or both `postgres` and `imgproxy`) using the existing Compose file (`backend/docker/docker-compose.yml`):
   ```bash
   cd backend
   docker compose -f docker/docker-compose.yml up -d imgproxy
   ```
   To start both Postgres and `imgproxy`:
   ```bash
   docker compose -f docker/docker-compose.yml up -d
   ```

3. **Configure `backend/.env`:**
   ```env
   IMGPROXY_BASE_URL=http://localhost:8080
   # Leave empty for local dev (uses /insecure URLs), OR set matching hex keys below:
   IMGPROXY_KEY=
   IMGPROXY_SALT=
   ```

   *(Optional — signed URLs in local dev)* Generate a random hex key and salt:
   ```bash
   # Node.js
   node -e "console.log('IMGPROXY_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
   node -e "console.log('IMGPROXY_SALT=' + require('crypto').randomBytes(32).toString('hex'))"
   ```
   Add both values to `backend/.env`, then restart `imgproxy` so Docker Compose passes them into the container:
   ```bash
   docker compose -f docker/docker-compose.yml up -d --force-recreate imgproxy
   ```

4. **Verify it is running:**
   ```bash
   curl http://localhost:8080/health
   # Expected: imgproxy is running
   ```

5. **Restart the ZetaAssist backend** so it picks up the updated `.env`:
   ```bash
   cd backend
   pnpm dev
   ```

6. **Stop / clean up:**
   ```bash
   docker compose -f docker/docker-compose.yml stop imgproxy
   ```

---

## Option 2: Setup Without Docker

`imgproxy` is a Go binary backed by `libvips`. You can run it directly on your machine without Docker.

### A. macOS (Homebrew)

1. Install `imgproxy`:
   ```bash
   brew install imgproxy
   ```
2. Export environment variables and start:
   ```bash
   mkdir -p backend/storage/public
   export IMGPROXY_BIND="127.0.0.1:8080"
   export IMGPROXY_LOCAL_FILESYSTEM_ROOT="$(pwd)/backend/storage/public"
   export IMGPROXY_ENABLE_WEBP_DETECTION="true"
   export IMGPROXY_ENABLE_AVIF_DETECTION="true"
   export IMGPROXY_MAX_SRC_RESOLUTION="25"
   # Optional: set IMGPROXY_KEY and IMGPROXY_SALT (hex strings) for signed URLs
   imgproxy
   ```

### B. Linux (Ubuntu / Debian)

1. Install runtime dependencies (`libvips`):
   ```bash
   sudo apt-get update && sudo apt-get install -y libvips-dev build-essential git golang-go
   ```
2. Build or download the `imgproxy` binary:
   ```bash
   # Option i: download a prebuilt release binary from https://github.com/imgproxy/imgproxy/releases
   # Option ii: build from source (requires Go and libvips-dev)
   git clone https://github.com/imgproxy/imgproxy.git
   cd imgproxy
   go build -o imgproxy .
   ```
3. Run pointing at `backend/storage/public`:
   ```bash
   mkdir -p /path/to/ZetaAssist/backend/storage/public
   IMGPROXY_BIND="127.0.0.1:8080" \
   IMGPROXY_LOCAL_FILESYSTEM_ROOT="/path/to/ZetaAssist/backend/storage/public" \
   IMGPROXY_ENABLE_WEBP_DETECTION="true" \
   IMGPROXY_ENABLE_AVIF_DETECTION="true" \
   IMGPROXY_MAX_SRC_RESOLUTION="25" \
   ./imgproxy
   ```

### C. Windows (Without Docker)

Because `imgproxy` depends on native C libraries (`libvips`, `libjpeg`, `libwebp`, etc.), the recommended non-Docker path on Windows is **WSL2** (Windows Subsystem for Linux):

1. Open a WSL2 Ubuntu terminal and install dependencies:
   ```bash
   sudo apt-get update && sudo apt-get install -y libvips-dev build-essential git golang-go
   ```
2. Clone and build `imgproxy` (or download a Linux release binary):
   ```bash
   git clone https://github.com/imgproxy/imgproxy.git
   cd imgproxy
   go build -o imgproxy .
   ```
3. Run `imgproxy` pointing to your Windows repo path via `/mnt/d/...`:
   ```bash
   mkdir -p /mnt/d/Projects/ZetaAssist/backend/storage/public
   IMGPROXY_BIND="0.0.0.0:8080" \
   IMGPROXY_LOCAL_FILESYSTEM_ROOT="/mnt/d/Projects/ZetaAssist/backend/storage/public" \
   IMGPROXY_ENABLE_WEBP_DETECTION="true" \
   IMGPROXY_ENABLE_AVIF_DETECTION="true" \
   IMGPROXY_MAX_SRC_RESOLUTION="25" \
   ./imgproxy
   ```
   WSL2 automatically forwards `localhost:8080` to Windows, so `http://localhost:8080/health` works from Windows PowerShell and browsers.

### Configure `backend/.env` (same for macOS / Linux / Windows WSL2)

```env
IMGPROXY_BASE_URL=http://localhost:8080
IMGPROXY_KEY=
IMGPROXY_SALT=
```

Verify health:
```bash
curl http://localhost:8080/health
```

---

## Troubleshooting

- **403 Forbidden on image URLs:** Ensure `IMGPROXY_KEY` and `IMGPROXY_SALT` in `backend/.env` exactly match the values passed to `imgproxy` (or leave both empty for local dev `/insecure` URLs).
- **404 Not Found on image URLs:** Confirm the file exists under `backend/storage/public/<storageKey>` and that `IMGPROXY_LOCAL_FILESYSTEM_ROOT` points to `backend/storage/public` (not `backend/storage`).
- **Port 8080 already in use:** Change `IMGPROXY_BIND` (or the host port in `backend/docker/docker-compose.yml`, e.g., `"127.0.0.1:8081:8080"`) and update `IMGPROXY_BASE_URL` in `backend/.env` to match.
- **Image not showing in Flutter Web:** Confirm the backend was restarted after updating `backend/.env`, and check the returned `thumbnail.url` in `/api/v1/products` or `/api/v1/stores/qr/{identifier}`.
