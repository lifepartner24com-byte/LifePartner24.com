# Lifepartner24: Deployment, Hosting & Backup Runbook (`DEPLOYMENT_AND_BACKUP.md`)

> **Audience:** Non-technical business operator / desktop administrator in Hyderabad, plus system installers.
> **Last updated:** 2026-12-04

---

## 1. Host Machine Checklist

- **Location & Directory:** Project code and data must **never** live inside a OneDrive-synced folder (such as `OneDrive\Desktop`). Keep code under `C:\Lifepartner24\app` (or current non-synced folder) and live data outside the web root, e.g.:
  - Database: `D:\Lifepartner24\data\db\lifepartner24.sqlite` (or `C:\Lifepartner24Data\db\...` if single drive during initial setup)
  - Encrypted uploads/files: `D:\Lifepartner24\data\files\`
  - Local backups: `E:\Lifepartner24\backups\` (separate physical internal/USB drive; confirm under `OI-24`/`OI-26`)
  - Logs: `C:\Lifepartner24\logs\`
- **Disk Encryption (`OI-24`):**
  - **Windows 10/11 Pro or Enterprise:** Enable **BitLocker** on both OS and data/backup drives; store the BitLocker recovery key on a printed sheet in the office safe (never on the desktop).
  - **If Windows Home:** Windows Home lacks full BitLocker device encryption controls; store data in a **VeraCrypt encrypted volume** auto-mounted at service startup or confirm upgrading the host OS to Windows Pro before launch.
- **Uninterruptible Power Supply (UPS, `OI-27`):**
  - Plug **both** the desktop PC and the broadband fiber router/ONT into a sine-wave UPS rated for at least 30–45 minutes runtime.
  - Configure BIOS/UEFI AC power recovery to **"Power On"** (or UPS software graceful shutdown when battery reaches 20%) so power cuts do not corrupt in-flight writes. SQLite WAL mode protects transaction atomicity across sudden power loss, and `PRAGMA integrity_check` verifies DB health on boot.

---

## 2. Secrets Management (Windows)

Secrets must **never** be committed to Git or placed in `.env` files readable by normal users.
1. Create a restricted folder `C:\Lifepartner24\secrets\` readable **only** by the dedicated Windows service account (`NT SERVICE\Lifepartner24` or local service user) and `Administrators`.
2. Generate strong random keys using `scripts/generate-keys.mjs` (Phase 2).
3. Encrypt secrets at rest with **Windows DPAPI** (`ProtectedData` / PowerShell `ConvertFrom-SecureString` / `SecretStore`) and load them at service startup into process environment variables—never echoing them to logs.
4. Keep an offline paper/USB escrow copy of `BACKUP_KEY` and BitLocker recovery key in the owner's safe.

---

## 3. Cloudflare Tunnel & Zero-Trust Access Setup (No Open Router Ports)

No port forwarding (`80`/`443`) is ever configured on the office router.

1. **Install `cloudflared` on Windows** (via MSI / winget) and authenticate (`cloudflared tunnel login`).
2. **Create Tunnel:** `cloudflared tunnel create lifepartner24-prod`.
3. **Configure `C:\ProgramData\cloudflared\config.yml`:**
   ```yaml
   tunnel: <TUNNEL_UUID>
   credentials-file: C:\ProgramData\cloudflared\<TUNNEL_UUID>.json

   ingress:
     - hostname: lifepartner24.com
       service: http://127.0.0.1:3000
     - hostname: www.lifepartner24.com
       service: http://127.0.0.1:3000
     - hostname: desk.lifepartner24.com
       service: http://127.0.0.1:3000
     - service: http_status:404
   ```
4. **DNS Records in Cloudflare:** Point `lifepartner24.com`, `www`, and `desk` as proxied `CNAME` records to `<TUNNEL_UUID>.cfargotunnel.com`.
5. **Cloudflare Dashboard Security Settings:**
   - **SSL/TLS:** Full (strict); Always Use HTTPS = On; HSTS enabled after verification.
   - **Scrape Shield / Speed:** **Disable** Rocket Loader, Email Address Obfuscation, and automatic Cloudflare Web Analytics (these inject inline scripts that conflict with our nonce CSP).
   - **Turnstile:** Create widget for `lifepartner24.com` + `www.lifepartner24.com`; store site key & secret key in env.
   - **Cloudflare Access (`desk.lifepartner24.com`):**
     - Application domain: `desk.lifepartner24.com`
     - Identity provider: **One-time PIN** (`ADR-001`)
     - Policy: Allow only explicit allowlisted staff email addresses (`OI-03`, `OI-25`).
     - Copy the Team Domain (`https://<team>.cloudflareaccess.com`) and Application Audience (`AUD`) tag into `CF_ACCESS_TEAM_DOMAIN` and `CF_ACCESS_AUD`.
6. **Install `cloudflared` as a Windows Service:** `cloudflared service install` (auto-starts on boot).

---

## 4. Process Supervision & Auto-Start on Boot

Run two single-instance Windows services (via **WinSW** or **NSSM**; **never** PM2 cluster mode):
1. **`Lifepartner24App`**: `node server.js` (Next.js production build bound strictly to `127.0.0.1:3000`).
2. **`Lifepartner24Worker`**: `node dist/worker.js` (background jobs: notifications, SLA alerts, backups, integrity checks, WAL checkpoints).

Set Windows Service recovery on both services:
- First failure: Restart service after 5 seconds.
- Second failure: Restart service after 15 seconds.
- Subsequent failures: Restart service after 60 seconds.
- Startup type: **Automatic (Delayed Start)** (ensures BitLocker/VeraCrypt volume mount finishes first).

### Log Rotation & OS Updates
- `pino` logs rotate daily into `C:\Lifepartner24\logs\` with 30-day retention and PII redaction enabled.
- Schedule Windows Updates for **Sunday 02:00–04:00 IST** (outside desk hours), with automatic reboot only outside business hours.

---

## 5. Backups, Integrity Checks & Restore Drill

### Automated Schedule
- **Every 10 minutes:** `PRAGMA wal_checkpoint(TRUNCATE)` during low activity.
- **Hourly (Backup Script `scripts/backup.ts`):**
  1. Uses SQLCipher-aware backup (`VACUUM INTO` or online backup API, verified in Phase 2 so **zero plaintext database file touches disk**).
  2. Packages DB snapshot + encrypted files directory + manifest checksum (`SHA-256`).
  3. Encrypts archive with `BACKUP_KEY` (AES-256-GCM authenticated stream) to the **second local drive** (retention: 24 hourly + 30 daily + 12 monthly).
- **Nightly (`02:30 IST`):** Copies encrypted archive to the off-machine encrypted backup target (`OI-26`).
- **Daily (`03:00 IST`):** Runs `scripts/integrity-check.ts` (`PRAGMA integrity_check` + `PRAGMA foreign_key_check`); creates a critical `integrity_failure` alert on any error.

### Step-by-Step Restore Drill (Test Quarterly)
1. Stop `Lifepartner24App` and `Lifepartner24Worker` services.
2. Copy the latest `.lp24bak` encrypted archive from the backup drive to a staging folder (`D:\Lifepartner24\restore-test\`).
3. Run:
   ```powershell
   npm run restore -- --archive D:\Lifepartner24\restore-test\latest.lp24bak --target D:\Lifepartner24\restore-test\out
   ```
4. The restore script verifies the archive `SHA-256`, decrypts using `BACKUP_KEY`, opens the restored SQLite file with `DB_KEY`, and runs `PRAGMA integrity_check` + `PRAGMA foreign_key_check`.
5. Only after verification passes, move the current DB aside (`*.pre-restore`) and swap in the verified DB + files, then start both services and test login + case listing.
6. Record the date, elapsed time (target RTO `< 4 hours`), and outcome in the operator logbook.
