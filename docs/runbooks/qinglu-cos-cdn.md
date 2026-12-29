# Qinglu COS + CDN runbook

Console checklist for dual-deploying `dist/site/` to Tencent COS (`site/`) with CDN origin. Do not store secrets in this repo.

## 1. COS bucket

- Create a **standard** storage bucket (e.g. region `ap-guangzhou`).
- Enable **versioning**.
- Add a lifecycle rule to expire noncurrent versions after **7–30 days**.

## 2. Prefix layout

| Prefix   | Access              | Purpose                          |
|----------|---------------------|----------------------------------|
| `site/`  | Public via CDN      | Static site (`dist/site/` mirror)     |
| `vault/` | Private (STS later) | Encrypted vault blobs + manifest |

## 3. CAM user for CI (site sync only)

Create a CAM sub-user or use API keys scoped for GitHub Actions:

- Allow: `cos:PutObject`, `cos:DeleteObject`, `cos:ListBucket` on **`site/*`** only (bucket + prefix).
- Deny or omit write access to `vault/*`.
- Plan a **separate** backup role later for `vault/*` (not used by site sync).

## 4. CDN

- Origin: the COS bucket; origin path **`/site`** (or equivalent prefix mapping to `site/` objects).
- Domain: custom hostname or Tencent **test domain** during validation.
- Enable **HTTPS** (managed or uploaded certificate).
- Cache: set CDN to respect origin `Cache-Control`, or add a rule to **not cache** `index.html` / `404.html` (origin sends `no-cache`).
- Keep query parameters in the cache key for `/vault/vault.json`. The deployed app requests `?release=<commit>` on the encrypted static snapshot to bypass older one-day caches. The site publisher refreshes the snapshot with `no-cache` before publishing entry pages. Signed requests to the live COS vault use separate URLs.

## 5. ICP / DNS

- A **custom mainland domain** on Tencent CDN requires **ICP filing**.
- Until filing is done: use the CDN test domain for speed checks; keep **GitHub Pages as primary DNS** for the public site.

## 6. GitHub Actions (dual deploy)

COS sync is **off by default**. When enabled, the workflow uploads the Pages artifact **first**, then runs COS sync with `continue-on-error: true`—a failed Tencent sync does **not** block GitHub Pages deploy; check the Actions log for the sync step if CDN is stale.

**Production vault sync on the deployed site** requires `VITE_COS_BUCKET`, `VITE_COS_REGION`, and `VITE_STS_ISSUER_URL` at **build** time (injected in the Deploy workflow from GitHub **variables**). Deploying without them produces a bundle with no COS vault client config; vault mutate/sync on the live site will not work after COS cutover.

| Type | Name | Purpose |
|------|------|---------|
| **Variable** | `COS_SYNC_ENABLED` | Set to `true` to run the `Sync dist to COS` step after the Pages artifact upload. GitHub does not allow `secrets` in step `if:`; use this flag instead. |
| **Variable** | `VITE_COS_BUCKET` | Bucket name baked into the static bundle for browser vault transport |
| **Variable** | `VITE_COS_REGION` | Region (e.g. `ap-guangzhou`) baked into the bundle |
| **Variable** | `VITE_STS_ISSUER_URL` | HTTPS STS issuer URL baked into the bundle |
| Secret | `COS_SECRET_ID` | CAM SecretId (required when sync enabled) |
| Secret | `COS_SECRET_KEY` | CAM SecretKey |
| Secret | `COS_BUCKET` | Bucket name |
| Secret | `COS_REGION` | Region (e.g. `ap-guangzhou`) |
| Secret | `CDN_PURGE_URLS` | Optional comma-separated URLs to log after sync |
| **Variable** | `COS_SITE_PREFIX` | Optional; object prefix under bucket (default `site`) |
| **Variable** | `CDN_DOMAIN` | Optional hostname; used to derive purge URL hints when `CDN_PURGE_URLS` is unset |

The site prefix defaults to `site` even when the workflow supplies an empty string. Uploads stop before publishing the entry pages if a required bundle fails. A failed COS step adds a warning and a job summary while Pages can still deploy. Check the COS step and both public entry pages before announcing a release.

**CDN purge:** The sync script only **logs** recommended purge URLs (from `CDN_PURGE_URLS` or derived from `CDN_DOMAIN`). Operators refresh CDN cache manually in the console until automated Tencent CDN API purge is implemented.

**Stale objects:** Sync uploads and overwrites keys present in `dist/site/`; it does **not** delete COS objects removed from the site. Prune/lifecycle for deleted paths is deferred.

## 7. Alarms

- CDN traffic: alert around **5 GB/month**.
- COS storage: alert around **1 GB**.

## 8. Rollback

**Immediate fallback without DNS changes.** Open [the independent Pages site](https://krazymud.github.io/) directly if [the primary site](https://erinamae.site/) is unavailable. Check the deployed entry and `/sw.js` on both origins before relying on matching versions. Browser storage, pending edits, notifications and remembered unlock keys are origin-specific. The standby may require an independent unlock. Cloud sync is intentionally limited there. Treat the standby as a reader, avoid new edits and return to the primary origin to resume syncing. A successful backup run or Git commit alone does not prove the Pages artifact contains that backup.

**Isolated drill.** Run `node --import tsx scripts/site-failover.mjs` and repeat with `--webkit`. The drill blocks a local test origin, opens a separate origin with a synthetic encrypted snapshot and no issuer access, checks a letter, locks the standby and restores the primary. This does not change DNS or certify a custom domain.

**Optional transfer of the primary hostname.** As checked on 2026-12-24, Pages did not have the primary domain configured. A DNS edit alone would not establish the Pages binding or its TLS certificate. Schedule a separate authorized maintenance window before changing the live route.

1. Record the current authoritative DNS targets and TTL, CDN origin, Pages settings and certificate state. Verify domain ownership and check [GitHub's custom domain procedure](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). Account for the default Pages URL redirecting after a custom domain is configured.
2. Preserve the working CDN configuration. Configure Pages for the exact hostname before pointing traffic to it. Use a supported apex record for the DNS provider. Allow for certificate provisioning and avoid relying on the default Pages certificate for a different hostname.
3. Verify HTTPS with a valid hostname and a response from the intended provider. A 200 from the previous CDN is inconclusive. Check the entry, worker version, hashed assets, audio ranges, unlock and sync with approved test data. On failure restore the recorded DNS target and verify CDN, TLS and existing sessions before removing any temporary Pages binding.
4. Keep COS `site/` and the private `vault/` namespace intact. Do not migrate or delete personal data during a traffic switch.

## Local sync

```bash
export COS_SECRET_ID=… COS_SECRET_KEY=… COS_BUCKET=… COS_REGION=…
npm run build
npm run sync:cos
```

Without credentials the script exits non-zero (`Missing COS_BUCKET`, etc.) and does not upload. Sync does not remove objects that no longer exist in `dist/site/`.

## One-shot vault migration (GitHub → COS)

Upload the encrypted vault from `public/vault/` to COS prefix `vault/` using **long-lived CAM keys** with `cos:PutObject` and `cos:HeadObject` on `vault/*` (not browser STS). Use a dedicated backup/migration CAM user—not the site-sync user in section 3.

```bash
export COS_SECRET_ID=… COS_SECRET_KEY=… COS_BUCKET=… COS_REGION=…
npm run vault:migrate-cos -- --dry-run   # list COS keys from local files; no credentials required
npm run vault:migrate-cos                # upload blobs + vault.json, HEAD verify, re-download vault.json
npm run vault:migrate-cos -- --force     # overwrite existing remote vault.json
```

The script refuses to run if remote `vault/vault.json` already exists unless `--force`. After upload it HEADs every object and compares downloaded `vault.json` bytes to the local file.

Optional: `COS_VAULT_PREFIX` (default `vault`).

## GitHub backup with an hourly target (COS → `public/vault/`)

COS is the live vault authority. GitHub keeps an encrypted mirror for history and Pages fallback. **Vault backup from COS** requests a run at minutes 8, 23, 38 and 53 and supports a manual run on `master`. [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) may delay or drop runs. These four opportunities improve the odds of an hourly backup without guaranteeing the interval. A successful run with no changes produces no commit.

Use Node 24 to run `node scripts/backup-health.ts` from the repository. This read-only report counts completed workflows over the last 48 hours, including the time since the last success. The workflow summary uses the same calculation and warns when the previous success is more than an hour old. The current run counts after it finishes. If the scheduler stops entirely, no job will be available to emit a warning. Recheck the report 24–48 hours after rollout. If backups are overdue, check the [run history](https://github.com/Krazymud/Krazymud.github.io/actions/workflows/vault-backup.yml) and run the existing workflow manually on `master` after checking for active writes.

| Type | Name | Purpose |
|------|------|---------|
| Secret | `COS_SECRET_ID` | CAM SecretId with **read** on `vault/*` |
| Secret | `COS_SECRET_KEY` | CAM SecretKey |
| Secret | `COS_BUCKET` | Bucket name |
| Secret | `COS_REGION` | Region (e.g. `ap-guangzhou`) |

CAM for backup (separate from site-sync user): allow `cos:GetObject` and `cos:ListBucket` on `vault/*` (and list prefix `vault/`). Do not grant write to `site/*` on the same keys if you split users.

The workflow serializes runs with `concurrency: vault-backup`. Node 24 runs `node scripts/backup-vault-from-cos.ts --require-vault` directly, then commits only changes in `public/vault/`. Each read has a 60-second timeout. Network errors, HTTP 408/429 and server errors get up to two retries. An object version or size change discards the candidate and restarts the entire listing up to twice. A missing or malformed manifest fails closed. A competing code-only commit can be rebased once. A competing backup stops the push.

Only a staged blob matching the listed size and a matching 32-digit content tag can be reused. [Multipart or opaque ETags](https://cloud.tencent.com/document/product/436/65644) fall back to downloads. A matching tag is only a transfer optimization. The job still compares the manifest before and after the transfer, has no passphrase and cannot verify references inside the encrypted manifest. Scheduled runs preserve older unlisted blobs.

Run `npm test -- scripts/backup-vault-restore.test.ts` for an isolated recovery drill. It simulates paginated COS responses, restores to an empty temporary directory and checks the decrypted note, thumbnail and original image. It also tests failures while preserving the previous directory. If a local process stops during the directory swap, inspect the ignored `.vault-stage-*/previous` and `next` directories before rerunning the job. Keep those directories out of the site and Git.

**Before migration** a manual backup without `--require-vault` skips a missing authority manifest. Scheduled jobs always require it.

Local pull (same env vars as migration):

```bash
export COS_SECRET_ID=… COS_SECRET_KEY=… COS_BUCKET=… COS_REGION=…
npm run vault:backup-cos              # download; leave extra local blobs
npm run vault:backup-cos -- --prune   # also delete local blobs absent from COS
```

Optional: `COS_VAULT_PREFIX` (default `vault`).

## 9. Browser vault client (Vite public env)

The encrypted vault transport reads **public** build-time variables (no secrets in the bundle). Set these in `.env` / CI when building a COS-backed vault:

| Variable | Purpose |
|----------|---------|
| `VITE_COS_BUCKET` | COS bucket name (same bucket as site sync; objects under `vault/` prefix) |
| `VITE_COS_REGION` | Region (e.g. `ap-guangzhou`) |
| `VITE_STS_ISSUER_URL` | HTTPS endpoint that mints short-lived STS credentials for browser `PutObject` / `GetObject` on `vault/*` |

`cosConfig.ts` maps these to `COS_VAULT_CONFIG` (`vaultPrefix` is fixed to `vault`). STS issuance and CAM scoping for `vault/*` are separate from the CI site-sync CAM user in section 3.

## 10. SCF STS issuer (`scf/sts-issuer`)

Browser clients POST `{ "gate": "<sync gate>" }` to a direct HTTPS endpoint in `VITE_STS_ISSUER_URL`. Redirects are rejected. The browser defaults to session-only unlock. Explicitly selecting “记住此设备” persists a non-extractable key and a sealed gate for this origin. The first visit after the change retires legacy automatic logins. Locking revokes remembered access and locks updated tabs in the same browser profile and origin. Encrypted pending edits survive. Close old tabs after rollout. See [the four-player origin cutover](mahjong-origin.md) before deploying the new split artifacts.

### CAM for STS parent keys

Create a CAM user (or use a sub-account) whose API keys are stored **only** in SCF environment variables—not in GitHub or the static site bundle:

- Allow `sts:AssumeRole` / `sts:GetFederationToken` as required by `qcloud-cos-sts` for the configured policy (see Tencent STS docs for your account).
- The inline policy in `index.js` allows only `cos:GetObject`, `cos:PutObject`, `cos:HeadObject` on the `STS_RESOURCE` ARN below.

### Build and deploy

```bash
cd scf/sts-issuer
npm ci --omit=dev --ignore-scripts
zip -r ../sts-issuer.zip index.js node_modules package.json
```

Upload `scf/sts-issuer.zip` to a **Node.js** SCF function (handler `index.main_handler`). Expose via **API Gateway** (POST) or **Function URL**; set `VITE_STS_ISSUER_URL` to that HTTPS URL.

### SCF environment variables

| Variable | Purpose |
|----------|---------|
| `STS_GATE` | Shared sync gate secret; must match the value users enter in the vault UI |
| `COS_SECRET_ID` | Parent CAM SecretId for STS |
| `COS_SECRET_KEY` | Parent CAM SecretKey |
| `STS_RESOURCE` | Full CAM resource ARN for `vault/*`, e.g. `qcs::cos:ap-guangzhou:uid/<APPID>:<bucket>/vault/*` |
| `CORS_ORIGIN` | Site origin allowed by CORS (e.g. `https://your.cdn.domain`); use `*` only for smoke tests |

### Responses

| Status | Body | Meaning |
|--------|------|---------|
| 200 | `{ secretId, secretKey, sessionToken, startTime, expiredTime }` | Temp creds (30 min default) |
| 400 | Invalid request | Invalid JSON or unsupported action |
| 401 | `{ "error": "gate" }` | Wrong or missing gate |
| 405 | `{ "error": "method" }` | Unsupported method |
| 429 | `{ "error": "rate" }` | Per-instance limit of 30 attempts per minute, including rejected attempts |
| 500 | `{ "error": "sts" }` | STS credential mint failed |
| 503 | `{ "error": "configuration" }` | Required issuer configuration is missing |

The Pages workflow does not deploy this function. Deploy SCF separately and confirm the gateway supplies client IP metadata or the [SCF function URL](https://cloud.tencent.com/document/product/583/96099) sets `x-scf-remote-addr` when metadata is absent. Missing, invalid or conflicting addresses share a fallback limit of 30 requests per minute per instance. Verify the authorized browser flow without copying request bodies or credentials to logs.

### Optional Web Push

The site works with the existing issuer. System reminders while the site is open use a device permission. Delivery after closing the site also requires the updated function and the following server-only variables.

| Variable | Purpose |
|---|---|
| `VAPID_PUBLIC_KEY` | The application server public key returned with an authenticated ticket |
| `VAPID_PRIVATE_KEY` | Matching private key kept only in SCF |
| `VAPID_SUBJECT` | Contact URI for the site operator, using HTTPS or mailto |

Generate a single stable VAPID key pair with the installed [web-push library](https://github.com/web-push-libs/web-push) in a private environment. Keep both the private key and real subscription URLs out of source control and logs. Leave all three variables unset to keep delivery disabled. Updating the existing SCF function preserves the client address. Check which version the function URL actually targets.

The issuer checks the public/private pairing and the HTTPS or mailto contact. Invalid settings keep STS available and withhold the push key. An expired subscription or a replaced key requires an explicit opt-in again. On iPhone use a [Home Screen web app](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) with notification permission. An OPTIONS response checks CORS only.

Run `node --import tsx scripts/vault-pair-check.mjs --push` for an isolated test of opt-in, an empty wake-up, opt-out, role change and lock. Browser subscriptions and the provider are simulated and no message is sent. A live delivery test requires an authorized test pair, the configured issuer, a supported device and an explicit recipient opt-in. Confirm the notification contains only the general message, and check renewed and revoked subscriptions.

The client offers the second reminder switch under 「今天 → 陪伴设置」 after browser permission and an authenticated ticket advertising push support. The last device enrolled for each role receives wake-ups. Its subscription URL is stored in the encrypted manifest. The issuer accepts authenticated requests only for supported browser push services and sends no message content. Push delivery failures do not roll back a successful vault write. Use a synthetic pair for testing and verify opt-out and locking before enabling for personal use.

### Mobile and offline verification

Run `node --import tsx scripts/mobile-layout.mjs`, repeat with `--webkit`, then run `node --import tsx scripts/offline-app.mjs`. The offline test creates an isolated loopback origin, exercises the actual service worker and removes its synthetic build on exit. The static shell caches only public app resources. A separate cache contains encrypted snapshots and up to 80 recently read objects of at most 1 MB each. Confirm outstanding edits are synced before clearing browser storage.

Online presence is opt-in. Two encrypted records under `vault/live/` are overwritten in place. The other client discards records after 42 seconds. The scheduled backup includes only the vault manifest and blobs. Sites serving the app need HTTPS, an uncached root `sw.js`, and the full set of hashed JS and CSS chunks for each release.

### Two-player mahjong

Opening the mahjong lobby uses the existing STS ticket to read a separate encrypted object at `vault/live/mahjong-v1.json`. The two seats share one table, the active or most recent match, and up to 12 score summaries. Keep this object out of the public site, static caches and scheduled backups. Do not expire it with presence data. The browser needs GET and PUT, conditional headers and access to the response ETag. No new function is required for this transport.

Two encrypted reaction mailboxes under `vault/live/mahjong-reactions-0.json` and `vault/live/mahjong-reactions-1.json` keep gestures independent from play. Each seat updates its own mailbox and polls the other while the table is active. The client only displays events from the current hand within 25 seconds. The shared album and pattern history use `vault/live/mahjong-collection-v2.json`, encrypted with the vault key. Keep this object persistent. The scheduled vault backup excludes all three live objects. The same STS permissions and conditional requests apply to these paths. Each active table generates additional COS reads, and interactions and album edits generate writes.

On unlock, the client migrates an existing plaintext album to encrypted local storage and verifies the result before removing the old entry. Favorites survive automatic pruning. The newest 36 unstarred cards are retained. Both devices should run the updated client for reactions and album changes to reach the other player.

The game is for two trusted players. Each browser validates the moves and displays only the permitted hand, but both clients have the shared vault key. Clearing browser storage changes the local seat ID. Return on the original device to resume or explicitly close a stranded table before opening a new one. Practice and pass-and-play share one encrypted local slot. The standalone demo has a separate local slot and no cloud access.

Run `node --import tsx scripts/mahjong-check.mjs` and repeat with `--webkit` to exercise a four-hand match on two isolated clients with simulated COS and STS. Add `--native-audio` for native voice playback and seek checks. Verify both GAMEPLAY_STATUS and AUDIO_STATUS. A browser that cannot start media returns status 2 if gameplay passed. Run `npm run mahjong:demo` to rebuild the offline practice and pass-and-play demo in `scripts/.cache/mahjong/index.html`.

## Release sequencing (COS vault cutover)

Before relying on vault sync on the **deployed** site (not just local `.env`):

1. Set GitHub **variables** `VITE_COS_BUCKET`, `VITE_COS_REGION`, `VITE_STS_ISSUER_URL` and redeploy so the bundle includes COS config.
2. Deploy and verify the **SCF STS issuer** (`STS_GATE`, CAM, `STS_RESOURCE`, CORS).
3. Run **one-shot** `vault:migrate-cos` so `vault/` exists on COS.
4. Enable **vault backup** (COS → `public/vault/`), inspect actual intervals and confirm a test edit syncs across devices.

Skipping step 1 breaks browser vault transport after cutover even if COS and SCF are healthy.

## 11. Acceptance checklist (live cutover)

Run from mainland China (or document a proxy-less check). Leave boxes unchecked until an operator records evidence (screenshot, header dump, workflow run URL). When all sections pass, update `docs/superpowers/specs/2026-10-15-qinglu-infra-cos-cdn-design.md` status to `已实现`.

### Phase A — static site + CDN

- [x] **Step 1:** Static site deployed to COS + CDN (`erinamae.site`, `COS_SYNC_ENABLED=true` in `.github/workflows/deploy.yml`).
- [x] **Step 1b:** HTML, the service worker, the web manifest and the static unlock snapshot use no-cache. HTML and the unlock snapshot are always uploaded.

### Phase B — vault on COS

Run `node --import tsx scripts/vault-pair-check.mjs` for a local rehearsal. Use `--webkit` and/or `--narrow` to check touch layouts at 390 or 320 pixels. This uses two isolated sessions and an in-memory encrypted test bucket. It exercises normal edits, simultaneous appends, competing letter drafts, ignored preconditions, lost acknowledgements and offline recovery. It never connects to the live bucket. For the live checks below, use a separately provisioned test prefix, scoped credentials and a test build. Never point synthetic writes at the personal vault.

The client conditionally reads the manifest just before and after each publish. If either check detects a competing write, it rereads and merges once. A second failure leaves the encrypted edit pending. The two reads narrow the race window. They cannot guarantee atomic updates if storage ignores conditional PUT. Confirm conditional behavior in the test deployment. Check both the saved text and the attached media after reopening each device.

- [x] **Step 2.1:** Live `vault/` exists on COS (109 encrypted blobs synced).
- [ ] **Step 2.2:** With an approved test vault, unlock on device A and edit a note or list. Unlock on device B and verify the edit appears.
- [ ] **Step 2.3:** Concurrent edit on two devices → one side shows「还没同步」or merge succeeds after retry; **no silent data loss**.
- [x] **Step 2.4:** `.github/workflows/vault-backup.yml` backs up COS `vault/` → `public/vault/`. Check actual intervals with the health report above.
- [x] **Step 2.5:** Browser vault writes use COS + STS issuer only (`useVaultMutate.ts` has no `api.github.com` calls).

### Phase C — DNS (after ICP)

- [x] **Step 3:** Custom domain `erinamae.site` serves via Tencent CDN.
- [ ] **Step 3b:** If a live primary-domain transfer is required, complete the approved [rollback drill](#8-rollback) with verified Pages binding, valid TLS and restoration evidence. The independent standby is usable without this step.

## Code ready (merged in COS+CDN infra PR)

Application and automation land in repo; Tencent console + secrets remain operator-owned:

| Area | What shipped |
|------|----------------|
| Site sync | `scripts/sync-cos-site.ts`, `npm run sync:cos`, GitHub Actions dual deploy (`COS_SYNC_ENABLED`) |
| COS signing | `src/vault/cosAuth.ts` (SigV4 for Node + browser creds) |
| Vault transport | `src/vault/cosVault.ts` (ETag conditional put, manifest + blobs) |
| STS issuer | `scf/sts-issuer/` (gate-gated short-lived `vault/*` creds) |
| Mutate cutover | `useVaultMutate` + UI copy for sync gate (COS path when `VITE_*` set) |
| Migration | `npm run vault:migrate-cos` (GitHub `public/vault/` → COS `vault/`) |
| GitHub backup | `npm run vault:backup-cos`, `.github/workflows/vault-backup.yml`, `node scripts/backup-health.ts` |
