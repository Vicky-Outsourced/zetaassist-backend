# ZetaAssist — Local Windows Nginx HTTPS Reverse Proxy

This guide documents the local Windows Nginx HTTPS reverse proxy setup exposing the ZetaAssist backend (`http://127.0.0.1:3000`) at `https://development.zetapod.in`.

---

## 1. Environment & Paths

| Component | Path / Value |
|---|---|
| **Nginx Installation** | `D:\Tools\nginx\nginx.exe` (`nginx/1.30.9`) |
| **Main Nginx Config** | `D:\Tools\nginx\conf\nginx.conf` (backup: `nginx.conf.bak`) |
| **Site Config** | `D:\Tools\nginx\conf\sites-enabled\development.zetapod.in.conf` |
| **OpenSSL (Git Bash)** | `C:\Program Files\Git\bin\bash.exe` -> `/mingw64/bin/openssl` (`OpenSSL 3.5.5`) |
| **SSL Directory** | `D:\Tools\nginx\ssl\` |
| **Private Key** | `D:\Tools\nginx\ssl\development.zetapod.in.key` (2048-bit RSA, never commit/share) |
| **CSR** | `D:\Tools\nginx\ssl\development.zetapod.in.csr` |
| **Certificate** | `D:\Tools\nginx\ssl\development.zetapod.in.crt` |
| **OpenSSL SAN Config** | `D:\Tools\nginx\ssl\development.zetapod.in.openssl.cnf` |
| **Management Scripts** | `D:\Tools\nginx\scripts\` |
| **Backend Upstream** | `http://127.0.0.1:3000` |

---

## 2. Management Commands (PowerShell)

Run from any PowerShell terminal:

```powershell
D:\Tools\nginx\scripts\validate-nginx.ps1   # Validate nginx.conf (nginx -t)
D:\Tools\nginx\scripts\start-nginx.ps1      # Validate & start Nginx
D:\Tools\nginx\scripts\stop-nginx.ps1       # Gracefully stop Nginx
D:\Tools\nginx\scripts\reload-nginx.ps1     # Validate & reload without dropping running instance
D:\Tools\nginx\scripts\restart-nginx.ps1    # Validate, stop, and start
D:\Tools\nginx\scripts\status-nginx.ps1     # Check process, ports 80/443/3000, and health endpoints
```

---

## 3. Health-Check & API URLs

- **Liveness:** `https://development.zetapod.in/api/v1/health`
- **Readiness (DB):** `https://development.zetapod.in/api/v1/health/ready`
- **OpenAPI 3.1 JSON (dev):** `https://development.zetapod.in/api/openapi.json`
- **Swagger UI (dev):** `https://development.zetapod.in/api/docs`

---

## 4. SSL Certificate Status & Trusted CA Issuance

Currently, `D:\Tools\nginx\ssl\development.zetapod.in.crt` is a **self-signed certificate** (SAN: `DNS:development.zetapod.in`) for local verification. Browsers and external clients such as **Google AI Studio** will **not** trust a self-signed certificate.

To install a publicly trusted certificate (e.g., Let's Encrypt / ZeroSSL / commercial CA):

1. Keep the existing private key (`development.zetapod.in.key`) and CSR (`development.zetapod.in.csr`), or use an ACME client (such as `win-acme`, `certbot`, or `lego`) with **DNS-01** validation (or **HTTP-01** once port 80 is publicly reachable).
2. Install the issued full-chain certificate (`fullchain.pem`) as `D:\Tools\nginx\ssl\development.zetapod.in.crt` (keeping `development.zetapod.in.key` unchanged if using the existing CSR).
3. Validate and reload Nginx:
   ```powershell
   D:\Tools\nginx\scripts\reload-nginx.ps1
   ```
4. Once trusted HTTPS is verified externally, you may optionally enable HSTS (`Strict-Transport-Security`) in `development.zetapod.in.conf`.

---

## 5. DNS, Router Port Forwarding & Windows Firewall

- **Public DNS (`zetapod.in`):**
  ```text
  Type: A
  Name: development
  Value: 157.50.5.172
  ```
  *(If IPv6 is configured on your WAN/LAN, add a matching `AAAA` record.)*
- **Router Port Forwarding:**
  ```text
  External TCP 80  -> 192.168.31.196 TCP 80
  External TCP 443 -> 192.168.31.196 TCP 443
  ```
- **Windows Firewall (Elevated PowerShell):** Allow inbound TCP `80` and `443` only. **Never** expose backend port `3000` or PostgreSQL port `5432`:
  ```powershell
  New-NetFirewallRule -DisplayName "Nginx HTTP (80)" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow
  New-NetFirewallRule -DisplayName "Nginx HTTPS (443)" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
  ```

---

## 6. CORS & Google AI Studio Integration

- **CORS Allowlist:** `backend/.env` currently sets `CORS_ALLOWED_ORIGINS=http://localhost:8080`. Add the exact Google AI Studio preview/app origin (comma-separated, no wildcard `*`) to `CORS_ALLOWED_ORIGINS` and restart the backend when testing browser requests from Google AI Studio.
- **Rate Limiting:** Nginx sets `X-Forwarded-For $remote_addr` and `X-Real-IP $remote_addr` so `enforceAuthRateLimit` (`src/middleware/rate-limit.ts`) uses the real client IP and cannot be spoofed via client-supplied `X-Forwarded-For` headers.
- **Cross-Site Refresh Cookies (`SameSite=Lax`):** `src/auth/cookies.ts` issues `za_refresh_token` with `SameSite=Lax`. In a browser, `fetch`/`XHR` from a different site (e.g., `*.aistudio.google.com` -> `development.zetapod.in`) will **not** send `SameSite=Lax` cookies.
  - **If Google AI Studio calls from a browser:** Use Bearer-token / mobile-style body refresh (`platform: "android"`/`"ios"` is not appropriate for web, or serve the frontend on a same-site origin under `zetapod.in`).
  - **If Google AI Studio uses a server-side proxy:** Forward `Origin`/`Referer` (or call from server-side) and relay `Set-Cookie` / `Cookie` headers between the proxy and `https://development.zetapod.in`.

---

## 7. Troubleshooting & Known Limitations

- **External `https://development.zetapod.in` times out:** Confirm router port forwarding (80/443 -> `192.168.31.196`), Windows Firewall inbound rules, and verify with your ISP that `157.50.5.172` is not behind CGNAT or inbound port 80/443 filtering.
- **Local testing without public routing:** Use `curl.exe -sk --resolve development.zetapod.in:443:127.0.0.1 https://development.zetapod.in/api/v1/health`.
- **Nginx won't reload:** Run `D:\Tools\nginx\scripts\validate-nginx.ps1` and check `D:\Tools\nginx\logs\error.log`.
