# OrchBiz — Personal-Device Verification Guide (Remaining Steps)

This runbook covers **only the remaining verification steps** on your Docker-capable personal device for **`MVP_Build`** (Milestone A sign-off + live verification of configurable categories and no-AI template drafting).

- **Scope:** Local Docker Compose verification only. Do **not** enable live external email/WhatsApp sending, paid LLM/third-party credentials, DNS changes, or production deployment.
- **Shell note:** All commands are for **Windows PowerShell 5.1+** (one command per line; no `&&`), run from the repository root.
- **Helper launcher:** Use `.\tools\local-stack.bat` (interactive menu) or run actions directly as shown below. Your existing local `.env` is **never** overwritten.

---

## Already Completed & Verified (Skipped Here)

The following baseline checks have already passed on `MVP_Build` (see [personal-device-verification-report.md](personal-device-verification-report.md)) and do **not** need to be repeated from scratch:

- Local clone, repo-local Git identity/hooks, `.env` generation, and Docker/Node/Java prerequisite checks
- Initial Compose boot (`postgres:16`, `n8n` `3.4.4`, `lead-api`) and `/actuator/health` = `UP`
- Live `notify-business-owner` dry-run workflow import/activation and full `lead-api-smoke.ps1` (`NBO-01` = `SENT`)
- Container restart persistence and PostgreSQL `pg_dump` backup verification (`36,610` bytes)
- `.\tools\local-stack.bat status` and `.\tools\local-stack.bat test-java` (auto JDK 17+/21 session switching)

---

## Remaining Step 1: Pull Latest `MVP_Build` & Rebuild Compose Stack

Make sure **Docker Desktop** (Linux containers) is running, then pull and apply the updated `docker-compose.yml` (pinned `n8nio/n8n:3.4.4`, `N8N_WEBHOOK_URL`) and rebuilt `lead-api` (Flyway V3 `allowed_intents` migration runs automatically against your existing PostgreSQL volume):

```powershell
git fetch origin
git checkout MVP_Build
git pull --ff-only origin MVP_Build
.\tools\local-stack.bat up
```

**Optional quick check (confirm `WEBHOOK_URL` deprecation warning is gone):**

```powershell
docker compose logs --tail 50 n8n
```

**Expected:**
- `postgres`, `n8n` (`3.4.4`), and `lead-api` are healthy; `/actuator/health` reports `UP`.
- `lead-api` applies Flyway migration `V3__tenant_classification_intents.sql` cleanly with zero errors.

---

## Remaining Step 2: Verify Live `classify-enquiry` & `draft-follow-up` (No-AI Template Path)

1. Open **http://localhost:5678** in your browser.
2. In **Credentials -> Create Credential -> Header Auth**, create the Lead API write-back credential (skip if already created):
   - **Credential Name:** `ORCHBIZ_ADMIN_API_REF`
   - **Name (Header):** `Authorization`
   - **Value:** `Bearer <your ORCHBIZ_ADMIN_TOKEN from .env>` *(include the `Bearer ` prefix)*
   - Save.
3. Import (or re-import to pick up `draftOnPending: true` and `allowedIntents` support) both workflows from files (**Workflows -> Import from File**):
   - **`catalogue\automations\classify-enquiry\classify-enquiry.workflow.json`**
   - **`catalogue\automations\draft-follow-up\draft-follow-up.workflow.json`**
4. Inspect both workflows before activating:
   - Bind webhook/internal trigger nodes to your Header Auth webhook credential (`LEAD_EVENTS_WEBHOOK_HEADER_REF` / existing `X-OrchBiz-Token` Header Auth credential).
   - Bind **`Save classification`** and **`Save draft (awaiting approval)`** to **`ORCHBIZ_ADMIN_API_REF`**.
   - Do **not** create `LLM_API_REF` for this no-AI test.
   - Confirm safe defaults in the Code nodes:
     - `classify-enquiry`: `aiDataConsent: false`, `draftOnPending: true`, `leadApiBaseUrl: 'http://lead-api:8080'`
     - `draft-follow-up`: `autoSend: false`, `aiDataConsent: false`, `useLlm: false`, `leadApiBaseUrl: 'http://lead-api:8080'`
5. **Save and Activate (Publish)** both workflows.
6. Enable both `lead-events` and `classify-enquiry` webhook targets in `.env`, recreate `lead-api`, run the smoke suite, and inspect the resulting leads + auto-generated drafts:

   ```powershell
   .\tools\local-stack.bat enable-classify
   .\tools\local-stack.bat smoke
   .\tools\local-stack.bat inspect
   ```

**Expected:**
- `smoke` prints `PASS` on all 11 checks (including `NBO-01`).
- In n8n **Executions**, **all three** workflows show green `Success` runs:
  1. `OrchBiz - notify-business-owner (lead.created)` (dry-run branch)
  2. `OrchBiz - classify-enquiry (lead.created)` (no-AI path → saves `classificationStatus: "pending"` → triggers `draft-follow-up`)
  3. `OrchBiz - draft-follow-up (lead.classified)` (no-AI template path → renders `other` template → saves `awaiting-approval` draft)
- `.\tools\local-stack.bat inspect` shows the latest `smoke-test-tenant` lead with `notification=SENT`, `classification=pending`, and **2 drafts** (`1` from `DFU-API` + `1` created live by `draft-follow-up`, both `source=template` and `status=awaiting-approval`).

*(If you ever deactivate `classify-enquiry` later, run `.\tools\local-stack.bat disable-classify` so `lead-api` stops retrying its webhook.)*

---

## Remaining Step 3 (Optional): Live Browser-to-Compose Submission (Angular + CORS)

1. Register the fictional demo tenant in `lead-api`:

   ```powershell
   .\tools\local-stack.bat register-demo-tenant
   ```

2. In a second terminal, start the Angular website template:

   ```powershell
   Set-Location .\catalogue\websites\business-landing-page\template
   npm ci
   npm start
   ```

3. Open **http://localhost:4200**, submit one fictional enquiry via the form, and confirm:
   - The page displays the confirmation state with no browser console/CORS errors.
   - `.\tools\local-stack.bat inspect` shows the new `example-learning-studio` lead (`notification=SENT`, `classification=pending`) with an automatically created `awaiting-approval` template draft.
   - All three n8n workflows show green executions for that submission.

---

## Remaining Step 4: Final Local Check, Stop Stack & Report Back

Run the automated test/scan check (auto-switches to JDK 17+/21 for the session) and stop containers (volumes preserved):

```powershell
.\tools\local-stack.bat test-java
.\tools\local-stack.bat stop
```

> **Never commit:** `.env`, real tokens/credentials, database dumps, or anything under `clients/<slug>/`.

### Report-Back Template (Remaining Checks)

```markdown
### Personal-Device Verification Update (MVP_Build)

- **Branch & Commit tested:** `MVP_Build` @ `<git rev-parse --short HEAD>`
- **Results:**
  - Remaining Step 1 (`local-stack.bat up` + pinned `n8n` `3.4.4` + Flyway V3 + `N8N_WEBHOOK_URL`): PASS / FAIL
  - Remaining Step 2 (`enable-classify` + `smoke` + `inspect`: live `notify-business-owner` + `classify-enquiry` no-AI + `draft-follow-up` template draft): PASS / FAIL
  - Remaining Step 3 (Optional live Angular browser-to-Compose submission + CORS): PASS / FAIL / SKIPPED
  - Remaining Step 4 (`local-stack.bat test-java` + `stop`): PASS / FAIL
- **Issues / Warnings / Notes (secrets redacted):**
  - ...
```
