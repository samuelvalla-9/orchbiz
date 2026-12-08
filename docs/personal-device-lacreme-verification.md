# Personal-Device Verification Procedure — La Crème Christmas Pre-Order Demo (`LC_Pitch`)

> **Why this procedure is needed:** On the enterprise workstation, Docker Desktop, Maven, outbound SMTP, and Google Sheets OAuth2 are unavailable. All frontend, unit, Playwright E2E/accessibility, catalogue schema, secret-scan, and n8n Code-node logic checks passed there, **but the live Docker Compose stack (`PostgreSQL + lead-api + n8n 3.4.4`), real inbox SMTP delivery, and live Google Sheets row append must be verified on your personal device before the client demo.**
>
> **Latest context (`LC_Pitch` @ `b7aaa92`):** Initial personal-device testing caught and fixed four real-world edge cases (commits `973b2fe`, `aa30b77`, `b7aaa92`):
> - **PowerShell 5.1 UTF-8 encoding:** `Invoke-PutJsonUtf8` in `tools/local-stack.ps1` (and the 14-day trial snippets) now sends raw UTF-8 bytes so `La Crème` (`è`) is preserved cleanly.
> - **Google Sheets layout & phone safety:** Split `Items & Total` into separate `Items` (Col F) and `Total` (Col G) columns (`A1:J1`, dropdown on `J2:J500`) and prefixed `+` phone numbers with `'` (`'+91...`) so `USER_ENTERED` doesn't parse them as formulas.
> - **Copy polish:** Simplified confirmation email and form delivery notices (removed em-dashes; consistent `Please ensure your phone number is correct.`).
> - **Angular CLI prompt:** Added `"analytics": false` to `angular.json`.
>
> Those results describe the stated commit, not later contact-configuration changes. Prepare
> the ignored contact file and configured workflow using [the demo runbook](lacreme-demo-runbook.md)
> and recheck the affected paths on the demo device.

---

## Verification Scope Matrix

| Check | Enterprise Device | Personal Device (This Procedure) |
|---|---|---|
| Angular unit tests (`app.spec.ts` + `lacreme-preorder.spec.ts`, 20 tests) | **PASS** | Optional re-check |
| Playwright E2E + axe WCAG 2.1 A/AA (`390×844` mobile + mocked `/api/leads`, 7 tests) | **PASS** | Optional re-check |
| Angular production build (`ng build`) | **PASS** | — |
| n8n Code-node logic (`tools/workflow-tests/code-nodes.test.js`) | **PASS** | Included in `test-java` |
| CLI `validate-catalogue`, fixture validation & `scan-secrets` | **PASS** | Included in `test-java` |
| Lead API Maven unit tests (`mvn test` on `platform/lead-api`) | Blocked (no Maven) | **REQUIRED (Step 2)** |
| Live Docker Compose stack (`postgres` + `lead-api` + `n8n 3.4.4`) | Blocked (no Docker) | **REQUIRED (Step 3)** |
| `PUT /api/admin/tenants/lacreme` & real `POST /api/leads` persistence | Blocked (no Docker) | **REQUIRED (Step 3 & 6)** |
| n8n `3.4.4` blueprint import (`emailSend` v2.1 + `googleSheets` v4.5) | Blocked (no Docker) | **REQUIRED (Step 5)** |
| Live SMTP inbox delivery (branded `#0B3B24` & `#D4AF37` HTML + WhatsApp CTA) | Blocked (enterprise network/SMTP) | **REQUIRED (Step 6)** |
| Live Google Sheets row append to `La Crème Daily Orders` + dropdown status | Blocked (no OAuth2/Docker) | **REQUIRED (Step 4–6)** |

---

## Step 1 — Sync Branch `LC_Pitch` on Your Personal Device

First, commit and push `LC_Pitch` from the enterprise device (after verifying `git status` shows only intended files and `.env` is untouched).

Then on your **personal device** (PowerShell, repo root):

```powershell
git fetch origin
git checkout LC_Pitch
git pull --ff-only origin LC_Pitch
git --no-pager status -sb
git --no-pager log -3 --oneline
```

The contact file and generated workflow are ignored by Git and must be prepared separately
on the personal device before the remaining steps.

---

## Step 2 — Run Full Java, Workflow & Secret Checks

Runs Lead API Maven tests (auto-selecting JDK 17+), n8n Code-node tests, and repository secret scanning in one step:

```powershell
.\tools\local-stack.bat test-java
```

**Expected:**
- `platform/lead-api` Maven tests: all PASS, 0 failures.
- `PASS workflow code-node checks (CLE-01/02/03, DFU-01/02/03, NBO La Crème live email + sheet row)`
- `PASS ... file(s) scanned, no secrets found`

---

## Step 3 — Start Compose Stack & Register the `lacreme` Tenant

Make sure Docker Desktop (Linux containers) is running, then run:

```powershell
# 1) Start/build PostgreSQL + n8n 3.4.4 + lead-api and wait for /actuator/health = UP
.\tools\local-stack.bat up

# 2) Register the "lacreme" tenant (dedupeWindowHours = 0 so every demo order sends fresh email + sheet row)
.\tools\local-stack.bat register-lacreme-tenant

# 3) Confirm tenant registration and API reachability
.\tools\local-stack.bat inspect
```

**Expected:**
- `API health: UP`
- `Registered tenant: lacreme (La Crème by <configured owner name>)`
- `inspect` shows `Tenant lacreme: 0 total lead(s)` (not `not registered or unreachable`).

---

## Step 4 — Create the "La Crème Daily Orders" Google Sheet

1. Create a new Google Sheet named **La Crème — Morning Baking Checklist**.
2. Rename the first tab to **`La Crème Daily Orders`** (exact spelling including accent `è`).
3. Populate Row 1 headers (`A1:J1`) either by importing `docs/lacreme-daily-orders-template.csv` or pasting:
   `Order ID` | `Created At` | `Delivery Date & Slot` | `Customer Name` | `Phone` | `Items` | `Total` | `Gift Note` | `Maps Link & Floor` | `Payment Status`
4. Add Data Validation dropdown on `J2:J500` with options:
   - `Pending Screenshot`
   - `UPI Verified`
   - `Dispatched`
   *(Or run the 1-paste Google Apps Script in `docs/lacreme-demo-runbook.md` to style the header in `#0B3B24` / `#D4AF37`, freeze Row 1, and apply the dropdown automatically.)*
5. Copy the **Spreadsheet ID** from the browser URL:
   `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`

---

## Step 5 — Import, Bind & Activate the Updated n8n Workflow

1. Open n8n at **<http://localhost:5678>**.
2. **Deactivate any older workflow** listening on webhook path `orchbiz/lead-events` (so two workflows do not fight over the same webhook path).
3. Import **`.lacreme-demo\notify-business-owner.configured.workflow.json`** generated from the private contact file.
4. Verify all nodes imported cleanly without missing node types or schema warnings:
   - `Lead event webhook`
   - `Validate and render`
   - `Send in staging or live?`
   - `Email confirmation (SMTP)` (`emailSend` v2.1)
   - `Append to Google Sheet?`
   - `Append to La Crème Daily Orders` (`googleSheets` v4.5)
   - `Dry-run or ignored (logged only)`
5. Bind credentials in the n8n UI (never commit real secrets to the repo):
   - **Lead event webhook** → Header Auth (`X-OrchBiz-Token` = `LEAD_EVENTS_WEBHOOK_TOKEN` from your local `.env`).
   - **Email confirmation (SMTP)** → your active SMTP credential (e.g., Gmail SMTP with an App Password).
   - **Append to La Crème Daily Orders** → Google Sheets OAuth2 credential.
     - *Note:* In Google Cloud Console → OAuth Client Authorized Redirect URIs, ensure `http://localhost:5678/rest/oauth2-credential/callback` is whitelisted and the **Google Sheets API** (and Google Drive API, if browsing sheets) is enabled.
6. Update two operator values inside the imported workflow:
   - Open **Validate and render** → change `CONFIG.tenantOverrides.lacreme.fromAddress` from `orchbiz-staging@example.com` to your verified SMTP sender address (e.g., `La Crème Pre-Orders <your-address@gmail.com>`).
   - Open **Append to La Crème Daily Orders** → replace `REPLACE_WITH_GOOGLE_SHEET_ID` with the `<SPREADSHEET_ID>` from Step 4, and confirm the Sheet Name resolves to `La Crème Daily Orders` with all 10 mapped columns.
7. Click **Save** and switch the workflow **Active / Published**.

---

## Step 6 — Live End-to-End Verification (Browser → API → n8n → Inbox + Google Sheet)

In a second PowerShell terminal, launch the Angular dev server (proxies `/api` → `http://localhost:8080`):

```powershell
Set-Location .\catalogue\websites\business-landing-page\template
npm ci
npm start
```

Open **<http://localhost:4200/lacreme>** in Chrome (press `F12` → Toggle Device Toolbar → `390 × 844` mobile view).

### Test Run A — Courier Delivery Pre-Order (Full Path)
1. Confirm the page shows:
   - Dark forest green (`#0B3B24`) & gold (`#D4AF37`) theme, zero horizontal scroll.
   - `Daily Slots Remaining: 6 of 10 baking slots left for tomorrow`.
   - *Kinder Bueno Tub* displays disabled **Sold Out** button.
   - Preferred date defaults to **tomorrow**.
2. Keep `1 × Christmas Special Box (₹1,250)` and add `1 × The Brookie (₹850)` → verify total updates to **₹2,100**.
3. Fill the form using **your own real email address**, a phone number, a valid Google Maps link (`https://maps.app.goo.gl/...`), Flat/Floor/Landmark, and a festive Gift Note.
4. Confirm the 3-point third-party courier notice appears right above **Reserve Baking Slot · ₹2,100**, then submit.
5. **Verify all 5 checkpoints:**
   - [ ] **Browser Confirmation Card:** Immediately shows unique `Order ID` (`LC-YYYYMMDD-XXXX`), the configured UPI number and payee, Copy button, and One-Tap WhatsApp CTA; slot banner decrements to `5 of 10`.
   - [ ] **Lead API & Outbox:** Wait ~6 seconds, then run `.\tools\local-stack.bat inspect` → confirms `Tenant lacreme: 1 total lead(s)` with `notification=SENT`.
   - [ ] **n8n Executions:** Open `http://localhost:5678` → Executions → latest run is green **Success**, with both `Email confirmation (SMTP)` and `Append to La Crème Daily Orders` executed.
   - [ ] **Real Inbox Email (Gmail Desktop + Mobile):** Arrives within seconds with `#0B3B24` & `#D4AF37` header, Order ID, itemized summary, `₹2,100`, configured UPI details, 3-point delivery notice, and a WhatsApp link to the configured number with the Order ID, Name, Items, Total, Date/Slot, and Maps link pre-filled.
   - [ ] **Google Sheet Row:** New row appears in `La Crème Daily Orders` with all 10 columns filled cleanly and Column J (`Payment Status`) set to `Pending Screenshot` as an active dropdown.

### Test Run B — Repeat Order Check (`dedupeWindowHours = 0`) & Self Pick-Up
1. Click **Place Another Pre-Order**, switch Order Type to **Self Pick-Up / Own Delivery** (confirm Maps Link & Flat/Floor inputs hide cleanly), select `Matilda Cake (₹680)`, and submit with the **same email and phone** as Test Run A.
2. **Verify:**
   - [ ] Lead API creates a **second** distinct lead (`duplicate: false`) and dispatches a new `lead.created` event.
   - [ ] Second confirmation email arrives in your inbox and a **second** row appends to `La Crème Daily Orders` with `Maps Link & Floor` = `Self Pick-Up / Own Delivery`.

### Test Run C — Generic Tenant Dry-Run Safety Check (Optional)
Run `.\tools\local-stack.bat smoke` and confirm `smoke-test-tenant` events hit the `Dry-run or ignored (logged only)` branch in n8n (no email sent, no Google Sheet row appended).

---

## Step 7 — Common Gotchas & Pre-Demo Capture Checklist

| Symptom | Likely Cause & Fix |
|---|---|
| Browser shows `403` ("Pre-orders for La Crème are not enabled") | Run `.\tools\local-stack.bat register-lacreme-tenant`. |
| `inspect` shows `notification=PENDING` or `FAILED` | Verify n8n workflow is **Active**, only one workflow uses `orchbiz/lead-events`, and `X-OrchBiz-Token` matches `LEAD_EVENTS_WEBHOOK_TOKEN` in `.env`. |
| Email lands in Spam or SMTP rejects `from` | Ensure `CONFIG.tenantOverrides.lacreme.fromAddress` in **Validate and render** matches the exact email account authenticated in your SMTP credential. |
| Google Sheets node errors on `sheetName` | Confirm the tab name is literally `La Crème Daily Orders` (with `è`, not `e`) and `documentId` is the raw Spreadsheet ID (not the full URL). |
| Phone number shows `#ERROR!` in Google Sheets | Fixed in `973b2fe`: regenerate and re-import the configured workflow, which prefixes `+`-leading phones with `'` (`'+91...`) for `USER_ENTERED` mode. |
| Tenant name `La Crème` shows garbled accent (`è`) | Fixed in `973b2fe`: run `.\tools\local-stack.bat register-lacreme-tenant` (uses raw UTF-8 bytes on PowerShell 5.1). |
| Google Sheets OAuth2 fails in local n8n | Add `http://localhost:5678/rest/oauth2-credential/callback` to your Google Cloud OAuth Client redirect URIs and add your Gmail as a Test User if the OAuth consent screen is in Testing mode. |

### Screenshots to Capture Before the Client Call
1. Mobile (`390×844`) top view of `/lacreme` showing dark green & gold hero, **Daily Slots Remaining**, and curated menu + out-of-stock item.
2. Mobile bottom view showing **Order Type**, **Third-Party Courier Notice**, and **Reserve Baking Slot · ₹…** button.
3. On-page confirmation screen with **Order ID**, the configured **UPI number**, and **Send Payment Screenshot on WhatsApp →**.
4. Real confirmation email open in Gmail mobile view.
5. Pre-filled WhatsApp compose screen after tapping the email CTA.
6. **La Crème Daily Orders** Google Sheet showing the appended rows and `Pending Screenshot` → `UPI Verified` dropdown.

---

## Verification Sign-Off Record

| Check | Status | Notes / Execution ID |
|---|---|---|
| `local-stack.bat test-java` | ☐ PASS / ☐ FAIL | |
| `local-stack.bat up` + `register-lacreme-tenant` | ☐ PASS / ☐ FAIL | |
| n8n `3.4.4` workflow import & activation | ☐ PASS / ☐ FAIL | |
| Test Run A — Live email received + WhatsApp CTA verified | ☐ PASS / ☐ FAIL | |
| Test Run A — Google Sheet row + dropdown verified | ☐ PASS / ☐ FAIL | |
| Test Run B — Repeat order (`dedupeWindowHours=0`) + Self Pick-Up | ☐ PASS / ☐ FAIL | |
| Demo test rows cleaned up from Google Sheet before call | ☐ DONE | |
