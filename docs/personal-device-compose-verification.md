# OrchBiz — Personal-Device Verification Guide (Docker Compose & Live n8n)

This guide is a step-by-step checklist for verifying the OrchBiz local backend stack (**PostgreSQL + Spring Boot Lead API + n8n**) and live workflow executions on a Docker-capable personal device.

- **Target branch:** `MVP_Build`
- **Scope:** Local verification only (Milestone A). Do **not** enable live external email/WhatsApp sending, paid third-party credentials, DNS changes, or production deployment.
- **Shell note:** All commands below are written for **Windows PowerShell 5.1+** (one command per line; no `&&`). Run every command from the repository root unless noted otherwise.
- **Automation helper:** Instead of running each manual command below, you can run `.\tools\local-stack.bat` (interactive menu) or invoke actions directly (`init`, `up`, `smoke`, `enable-classify`, `disable-classify`, `verify-persistence`, `register-demo-tenant`, `test-java`, `status`, `stop`). n8n UI steps (creating credentials, importing/activating workflows) still happen in `http://localhost:5678`.

---

## Step 1: Clone or Sync the `MVP_Build` Branch

### Fresh clone

```powershell
git clone --branch MVP_Build https://samuelvalla-9@github.com/samuelvalla-9/orchbiz.git
Set-Location .\orchbiz
```

### Existing local clone

```powershell
Set-Location C:\path\to\orchbiz
git fetch origin
git checkout -B MVP_Build origin/MVP_Build
git status -sb
```

### Configure repository-local Git identity & commit guard (once per clone)

```powershell
git config --local user.name "samuelvalla-9"
git config --local user.email "samuelvictorvalla@gmail.com"
git config --local credential.username "samuelvalla-9"
git config --local core.hooksPath tools/hooks
```

---

## Step 2: Check Installed Prerequisites

Run each command and note the output for your report:

```powershell
docker version
docker compose version
java -version
mvn -version
node --version
npm --version
```

**Expected baseline:**
- **Docker Engine + Compose v2** running (both Client and Server sections visible in `docker version`; Linux containers enabled).
- **Java 17+** and **Maven 3.9+** (required for CLI/hook checks).
- **Node.js 24 LTS** and **npm 11** (needed only for the optional Step 7 Angular preview).

> Do **not** copy corporate proxy settings or `.env` files from another device.

---

## Step 3: Create Local `.env` and Start the Compose Stack

1. Copy `.env.example` to `.env` (skip if `.env` already exists) and confirm Git ignores it:

   ```powershell
   Copy-Item .env.example .env
   git check-ignore .env
   ```

   `git check-ignore .env` must print `.env`.

2. Generate strong random local values in PowerShell (run once per secret you need):

   ```powershell
   -join ((48..57)+(65..90)+(97..122) | Get-Random -Count 40 | ForEach-Object {[char]$_})
   ```

3. Open `.env` and replace **every** `change-me-*` placeholder:
   - `POSTGRES_PASSWORD`
   - `N8N_ENCRYPTION_KEY` *(keep this stable once generated—changing it later invalidates saved n8n credentials)*
   - `ORCHBIZ_ADMIN_TOKEN`
   - `LEAD_EVENTS_WEBHOOK_TOKEN`
   - Leave `LEAD_EVENTS_WEBHOOK_URL` commented out for now (Compose defaults it to `http://n8n:5678/webhook/orchbiz/lead-events`).

4. Validate Compose config, build, and start the stack:

   ```powershell
   docker compose config --quiet
   docker compose up -d --build
   docker compose ps
   ```

5. Check API health and record the exact `n8n` version running (so we can pin `docker-compose.yml` away from `:latest`):

   ```powershell
   Invoke-RestMethod http://localhost:8080/actuator/health
   docker compose exec n8n n8n --version
   ```

   **Expected:** `postgres`, `n8n`, and `lead-api` are all running/healthy; `/actuator/health` returns `status: UP`.

   If any service fails to start, inspect its logs before continuing:

   ```powershell
   docker compose logs --tail 100 lead-api
   docker compose logs --tail 100 n8n
   ```

---

## Step 4: Verify Live `notify-business-owner` Execution (Dry-Run)

1. Open **http://localhost:5678** in your browser and complete local n8n owner-account setup.
2. Go to **Credentials -> Create Credential -> Header Auth**:
   - **Credential Name:** `LEAD_EVENTS_WEBHOOK_HEADER_REF`
   - **Name (Header):** `X-OrchBiz-Token`
   - **Value:** exact `LEAD_EVENTS_WEBHOOK_TOKEN` from your `.env`
   - Save.
3. Import **`catalogue\automations\notify-business-owner\notify-business-owner.workflow.json`** into n8n (**Workflows -> Import from File**).
4. Inspect the imported workflow before activating:
   - Open **Lead event webhook**: confirm Header Auth is bound to `LEAD_EVENTS_WEBHOOK_HEADER_REF`.
   - Open **Validate and render**: confirm `CONFIG.mode` is `'dry-run'` (do **not** change to live email).
   - Open **Email staging inbox**: if n8n requires an SMTP credential to save/publish, create a dummy **SMTP** credential named `SMTP_CREDENTIAL_REF` pointing to a non-routable local address (e.g., `127.0.0.1:2525`); the dry-run branch never invokes it.
5. **Save and Activate (Publish)** the workflow so its production `/webhook/orchbiz/lead-events` endpoint is live.
6. Set your admin token in the current PowerShell session (without printing or committing it) and run the full smoke test **without** `-SkipNotification`:

   ```powershell
   $env:ORCHBIZ_ADMIN_TOKEN = Read-Host "Paste ORCHBIZ_ADMIN_TOKEN from .env"
   .\tools\smoke\lead-api-smoke.ps1 -BaseUrl http://localhost:8080
   ```

   **Expected:** Every check prints `PASS`, including:
   - `PASS HEALTH`, `PASS AUTH`, `PASS TENANT`
   - `PASS CSL-01` .. `PASS CSL-04`, `PASS SPAM`
   - `PASS CLE-API`, `PASS DFU-API`
   - **`PASS NBO-01`** (`lead.created event delivered to webhook (SENT)`)

7. Open n8n **Executions** and inspect the actual run of **`OrchBiz - notify-business-owner (lead.created)`**:
   - Confirm the execution succeeded (green).
   - Confirm it took the **`Dry-run or ignored (logged only)`** branch.
   - Confirm the rendered output contains the smoke-test lead fields (`full_name`, `phone`, `email`, `course_interest`, `leadId`).

---

## Step 5: Verify Persistence Across Container Restart

Restart the stack and verify that leads and drafts created in Step 4 survive in PostgreSQL:

```powershell
docker compose restart
Start-Sleep -Seconds 5
Invoke-RestMethod http://localhost:8080/actuator/health
Invoke-RestMethod -Headers @{ Authorization = "Bearer $env:ORCHBIZ_ADMIN_TOKEN" } "http://localhost:8080/api/admin/tenants/smoke-test-tenant/leads?limit=5" | ConvertTo-Json -Depth 5
```

**Expected:** The smoke-test lead from Step 4 is still returned with `notificationStatus: "SENT"`.

### Optional: Verify PostgreSQL Backup (`pg_dump`)

Run a quick dump to a temporary path **outside** the repository to confirm backup tooling works:

```powershell
docker compose exec -T postgres pg_dump -U orchbiz orchbiz > "$env:TEMP\orchbiz-backup-test.sql"
(Get-Item "$env:TEMP\orchbiz-backup-test.sql").Length
Remove-Item "$env:TEMP\orchbiz-backup-test.sql"
```

**Expected:** Non-zero byte count and zero exit code.

---

## Step 6: Verify `classify-enquiry` (No-AI Consent Path) & `draft-follow-up` Import

1. In n8n **Credentials**, create a second **Header Auth** credential:
   - **Credential Name:** `ORCHBIZ_ADMIN_API_REF`
   - **Name (Header):** `Authorization`
   - **Value:** `Bearer <your ORCHBIZ_ADMIN_TOKEN from .env>` *(include the `Bearer ` prefix)*
   - Save.
2. Import both workflows from files:
   - **`catalogue\automations\classify-enquiry\classify-enquiry.workflow.json`**
   - **`catalogue\automations\draft-follow-up\draft-follow-up.workflow.json`**
3. Inspect both workflows before activating:
   - Confirm every HTTP/Webhook node is bound to the intended `*_REF` credential (webhook uses `LEAD_EVENTS_WEBHOOK_HEADER_REF`; API write-backs use `ORCHBIZ_ADMIN_API_REF`; do **not** create `LLM_API_REF` for this test).
   - Confirm `CONFIG.aiDataConsent` is `false`, `CONFIG.autoSend` is `false`, `CONFIG.useLlm` is `false`, and `CONFIG.leadApiBaseUrl` is `'http://lead-api:8080'`.
4. **Save and Activate (Publish)** both workflows.
5. In your local `.env`, uncomment and set `LEAD_EVENTS_WEBHOOK_URL` to both targets:

   ```env
   LEAD_EVENTS_WEBHOOK_URL=http://n8n:5678/webhook/orchbiz/lead-events,http://n8n:5678/webhook/orchbiz/classify-enquiry
   ```

6. Recreate only `lead-api` so it picks up the updated `.env`, then re-run the smoke test:

   ```powershell
   docker compose up -d lead-api
   Start-Sleep -Seconds 5
   .\tools\smoke\lead-api-smoke.ps1 -BaseUrl http://localhost:8080
   ```

7. Open n8n **Executions** and verify:
   - **`OrchBiz - notify-business-owner (lead.created)`** executed cleanly in dry-run mode.
   - **`OrchBiz - classify-enquiry (lead.created)`** executed cleanly, skipped any LLM call because `aiDataConsent` is `false`, and wrote `classificationStatus: "pending"` back to `lead-api`.
   - *(Known limitation: `draft-follow-up` does not trigger automatically when classification is `pending`; fixing the no-AI template-drafting path is planned after this verification.)*

---

## Step 7 (Optional): Live Browser-to-Compose Check

Run this if you have **Node 24 LTS** installed on your personal device:

1. Register the fictional demo tenant in `lead-api`:

   ```powershell
   $tenantBody = @{
     displayName = 'Example Learning Studio'
     requiredFields = @('full_name', 'email', 'course_interest')
     dedupeWindowHours = 24
     active = $true
   } | ConvertTo-Json

   Invoke-RestMethod -Method Put `
     -Uri "http://localhost:8080/api/admin/tenants/example-learning-studio" `
     -Headers @{ Authorization = "Bearer $env:ORCHBIZ_ADMIN_TOKEN" } `
     -ContentType "application/json" `
     -Body $tenantBody
   ```

2. Start the Angular public website template in a second terminal:

   ```powershell
   Set-Location .\catalogue\websites\business-landing-page\template
   npm ci
   npm start
   ```

3. Open **http://localhost:4200**, submit one fictional enquiry via the form, and confirm:
   - The page displays the confirmation state without browser console/CORS errors.
   - The lead is returned by:

     ```powershell
     Invoke-RestMethod -Headers @{ Authorization = "Bearer $env:ORCHBIZ_ADMIN_TOKEN" } "http://localhost:8080/api/admin/tenants/example-learning-studio/leads?limit=5" | ConvertTo-Json -Depth 5
     ```

   - Both `notify-business-owner` and `classify-enquiry` appear in n8n **Executions** for that submission.

---

## Step 8: Push Only Verified Repo Changes (Optional) & Clean Up

### Never commit
- `.env` or any real credentials / tokens
- Database dumps or raw token-bearing logs
- Anything under `clients/<slug>/`

### Optional commit to push back on `MVP_Build`
If Compose succeeded and you want to pin the exact tested `n8n` version in `docker-compose.yml` (replace `n8nio/n8n:latest` with `n8nio/n8n:<exact-version-from-step-3>`)—or if you had to fix a small Compose/workflow issue:

```powershell
git status -sb
git diff
git add docker-compose.yml
.\tools\orchbiz.ps1 scan-secrets --staged
git -c user.name="samuelvalla-9" -c user.email="samuelvictorvalla@gmail.com" commit -m "chore(compose): pin verified n8n image version"
git push -u origin MVP_Build
```

*(If you did not modify any tracked files, no commit or push is needed—just bring back the report below.)*

To stop the containers when finished (volumes are preserved):

```powershell
docker compose stop
```

---

## Step 9: Report-Back Template

Copy and fill this in when reporting back on your AI-assisted device:

```markdown
### Personal-Device Verification Report (MVP_Build)

- **Branch & Commit tested:** `MVP_Build` @ `<git rev-parse --short HEAD>`
- **Versions:**
  - Docker / Compose: `<version>`
  - Java / Maven: `<version>`
  - Node / npm: `<version>`
  - Exact n8n container version: `<version>`
- **Results:**
  - Step 3 (`docker compose up` + `/actuator/health`): PASS / FAIL
  - Step 4 (`lead-api-smoke.ps1` with `NBO-01` + n8n dry-run execution): PASS / FAIL
  - Step 5 (Restart persistence + optional `pg_dump`): PASS / FAIL
  - Step 6 (`classify-enquiry` no-AI execution + `draft-follow-up` import): PASS / FAIL
  - Step 7 (Optional live browser-to-Compose submission): PASS / FAIL / SKIPPED
- **Pushed to `origin/MVP_Build`?** Yes (`<commit-sha>`) / No
- **Issues / Warnings / Notes (secrets redacted):**
  - ...
```
