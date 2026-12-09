# La Crème After-Hours Pre-Order Demo — Step-by-Step Setup & Verification Guide

Follow these steps in order on your Docker-capable Windows device to set up, verify, and run the **La Crème** after-hours pre-order demo (`/lacreme` → OrchBiz Lead API → n8n live branded confirmation email + `"La Crème Daily Orders"` Google Sheet).

> **Privacy & Safety Note:** Client contact/UPI details are kept out of Git in a local, git-ignored `contact.json` file. Never place passwords, API keys, or secrets in `contact.json`.

---

## Step 1 — Sync Branch `LC_Pitch` & Run Automated Checks

From the repository root in PowerShell:

```powershell
git fetch origin
git checkout LC_Pitch
git pull --ff-only origin LC_Pitch
```

Run the Java Lead API tests, n8n Code-node logic tests, and repository secret scan:

```powershell
.\tools\local-stack.bat test-java
```

**Expected:** All Lead API tests PASS, `PASS workflow code-node checks`, and `no secrets found`.

---

## Step 2 — Create Local Contact Config & Generate the n8n Workflow

Both the `/lacreme` frontend and the n8n workflow read the same git-ignored contact config. Create it once per demo device:

```powershell
$contactDir = 'catalogue\websites\business-landing-page\template\public\assets\demos\lacreme'
New-Item -ItemType Directory -Force -Path $contactDir | Out-Null
$contactFile = Join-Path $contactDir 'contact.json'
if (-not (Test-Path $contactFile)) {
  Copy-Item 'tools\lacreme-demo.config.example.json' $contactFile
}
```

1. Open `catalogue\websites\business-landing-page\template\public\assets\demos\lacreme\contact.json` and fill in:
   - `ownerName` — owner name shown in the brand byline and confirmation email
   - `greetingName` — first name used in the pre-filled WhatsApp greeting
   - `upiNumber` — 10-digit UPI mobile number
   - `upiPayee` — UPI payee name
   - `whatsappNumber` — digits-only WhatsApp number including country code (e.g., `91...`)

2. Generate the configured n8n import file:

   ```powershell
   node tools\prepare-lacreme-demo.js --force
   ```

   This writes the git-ignored file **`.lacreme-demo\notify-business-owner.configured.workflow.json`** (with `lacreme` set to `live` mode and all other tenants kept in `dry-run`).

   > If you edit `contact.json` later, re-run `node tools\prepare-lacreme-demo.js --force` and re-import the workflow into n8n.

---

## Step 3 — Start the Local Stack & Register Tenant `lacreme`

Make sure **Docker Desktop (Linux containers)** is running, then run:

```powershell
# 1) Start PostgreSQL 16 + n8n 3.4.4 (http://localhost:5678) + Lead API (http://localhost:8080)
.\tools\local-stack.bat up

# 2) Register tenant "lacreme" (uses raw UTF-8 JSON bytes and dedupeWindowHours = 0)
.\tools\local-stack.bat register-lacreme-tenant

# 3) Confirm the tenant is registered
.\tools\local-stack.bat inspect
```

**Expected:**
- `API health: UP`
- `Registered tenant: lacreme (La Crème by ...)`
- `inspect` lists `Tenant lacreme` without errors.

---

## Step 4 — Set Up the `"La Crème Daily Orders"` Google Sheet

1. Create a Google Sheet named **La Crème — Morning Baking Checklist**.
2. Rename the first tab to **`La Crème Daily Orders`** (exact spelling including `è`).
3. Add Row 1 headers (`A1:J1`) by importing `docs/lacreme-daily-orders-template.csv` or pasting:

   | A | B | C | D | E | F | G | H | I | J |
   |---|---|---|---|---|---|---|---|---|---|
   | `Order ID` | `Created At` | `Delivery Date & Slot` | `Customer Name` | `Phone` | `Items` | `Total` | `Gift Note` | `Maps Link & Floor` | `Payment Status` |

4. Add a Data Validation dropdown on **`J2:J500`** with options:
   - `Pending Screenshot`
   - `UPI Verified`
   - `Dispatched`

   *(Optional 5-second auto-formatter)* Open **Extensions → Apps Script**, paste and run:

   ```javascript
   function setupLaCremeSheet() {
     const ss = SpreadsheetApp.getActiveSpreadsheet();
     const sheet = ss.getSheetByName('La Crème Daily Orders') || ss.getActiveSheet().setName('La Crème Daily Orders');
     const headers = [
       'Order ID', 'Created At', 'Delivery Date & Slot', 'Customer Name',
       'Phone', 'Items', 'Total', 'Gift Note', 'Maps Link & Floor', 'Payment Status'
     ];
     sheet.getRange(1, 1, 1, headers.length).setValues([headers])
       .setBackground('#0B3B24').setFontColor('#D4AF37').setFontWeight('bold');
     sheet.setFrozenRows(1);
     const rule = SpreadsheetApp.newDataValidation()
       .requireValueInList(['Pending Screenshot', 'UPI Verified', 'Dispatched'], true)
       .setAllowInvalid(false).build();
     sheet.getRange('J2:J500').setDataValidation(rule);
     sheet.autoResizeColumns(1, headers.length);
   }
   ```

5. Copy the **Spreadsheet ID** from the browser URL:
   `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`

---

## Step 5 — Import, Bind & Activate the n8n Workflow

1. Open n8n at **<http://localhost:5678>**.
2. **Deactivate any older workflow** using webhook path `orchbiz/lead-events` so only one workflow handles it.
3. Import **`.lacreme-demo\notify-business-owner.configured.workflow.json`** (from Step 2).
   *(Do not import the tracked template directly—it intentionally omits contact details.)*
4. Bind the three credentials in n8n:
   - **Lead event webhook** → Header Auth (`X-OrchBiz-Token` = `LEAD_EVENTS_WEBHOOK_TOKEN` from your local `.env`).
   - **Email confirmation (SMTP)** → your active SMTP credential (e.g., Gmail SMTP with App Password).
   - **Append to La Crème Daily Orders** → Google Sheets OAuth2 credential.
     - *Local OAuth note:* In Google Cloud Console → OAuth Client Authorized Redirect URIs, include `http://localhost:5678/rest/oauth2-credential/callback`, enable the **Google Sheets API**, and add your Gmail as a Test User if the consent screen is in Testing mode.
5. Configure two operator fields in the imported workflow:
   - **Validate and render** → change `CONFIG.tenantOverrides.lacreme.fromAddress` to your verified SMTP sender (e.g., `La Crème Pre-Orders <your-gmail@gmail.com>`).
   - **Append to La Crème Daily Orders** → replace `REPLACE_WITH_GOOGLE_SHEET_ID` with `<SPREADSHEET_ID>` from Step 4 and verify all 10 columns map cleanly (`Order ID` through `Payment Status`).
6. Click **Save** and toggle the workflow **Active / Published**.

---

## Step 6 — Launch the Mobile-First `/lacreme` Pre-Order Page & Owner Kitchen Controls

In a second PowerShell terminal (proxies `/api` → `http://localhost:8080`):

```powershell
Set-Location .\catalogue\websites\business-landing-page\template
npm ci
npm start
```

Open Chrome (`F12` → Toggle Device Toolbar → `390 × 844` mobile view):
- **Customer Pre-Order Page:** **<http://localhost:4200/lacreme>** *(no public Kitchen Controls button)*
- **Owner Kitchen Controls (Private, Passcode-Protected):** **<http://localhost:4200/lacreme/kitchen>** *(unlock with `ORCHBIZ_KITCHEN_PASSCODE` from your local `.env`)*

---

## Step 7 — End-to-End Verification & Live Client Demo Script

> **Demo Framing Reminder:** Position the live demo and 14-day free trial strictly as **Stage 1 — a dedicated After-Hours Pre-Order Link (open after 10:30 PM when the store is closed)** that runs alongside `airmenus.in/lacreme` without disturbing daytime orders or wasting her paid AirMenus plan. After the 14-day trial succeeds, **Stage 2** is running this **paid After-Hours Pre-Order service reliably alongside AirMenus** until her AirMenus contract expires. Position **Stage 3 — the Complete Unified Branded Website** (live daytime orders + after-hours pre-orders in one link) specifically for when her AirMenus contract expires. See [lacreme-client-pitch-and-discovery-playbook.md](lacreme-client-pitch-and-discovery-playbook.md) for the exact discovery questions and script.

### Test Run A — Courier Delivery Pre-Order (Customer View)
1. Confirm dark green (`#0B3B24`) & gold (`#D4AF37`) styling, zero horizontal scroll at `390×844`, the `After-Hours Pre-Orders` pill, `Live Daily Stock: 31 bakes left across 5 items for tomorrow`, per-item remaining badges (`6 of 6 left for tomorrow`, `8 of 8 left for tomorrow`, etc.), tomorrow's default date, disabled **Sold Out** button on *Kinder Bueno Tub*, and zero public Kitchen Controls link in the footer.
2. Select `1 × Signature Tasting Box (₹1,250)` + `1 × The Brookie (₹850)` → confirm total shows **₹2,100** (note: no coupons or gateway markups).
3. Show the mobile checkout helpers:
   - **Cart Items card:** adjust quantities inline and add a sample **Order Instruction** (e.g., *"Less sweet please"*).
   - **Saved Delivery Addresses picker:** tap **Saved Delivery Addresses**, save a **Home** / **Work** address (with Google Maps link + Flat/Floor/Landmark, or try the GPS pin helper), and tap **CONFIRM LOCATION** to auto-fill the delivery fields.
   - **Expandable Total Bill & Sticky Bottom Bar:** tap **Total Bill ₹2,100** to show **₹0 platform & gateway fees** (saving ~₹105 vs. a 5% gateway markup).
4. Enter **your own email**, phone number, and an optional Gift Note, confirm the 3-point third-party courier notice appears above the submit button, and tap **Reserve Baking Slot · ₹2,100** (or **RESERVE SLOT** on the sticky bar).
5. Verify all 5 checkpoints:
   - [ ] **On-page confirmation:** Shows unique `Order ID`, configured UPI number & payee, Copy button, Order Instructions, and pre-filled One-Tap WhatsApp CTA; live stock decrements by the exact ordered quantities (`31 → 29 bakes left`, *Signature Tasting Box* `6 → 5 left`, *The Brookie* `8 → 7 left`).
   - [ ] **Lead API outbox:** After ~6 seconds, `.\tools\local-stack.bat inspect` shows `notification=SENT`.
   - [ ] **n8n Executions:** Latest run is green **Success** with both SMTP email and Google Sheets nodes executed.
   - [ ] **Real Inbox Email:** Dark green & gold HTML email arrives within seconds with Order ID, itemized total, Order Instructions, UPI instructions, 3-point delivery notice, and working pre-filled WhatsApp CTA.
   - [ ] **Google Sheet Row:** New row appears in `La Crème Daily Orders` with all 10 columns (`Items` in Col F, `Total` in Col G, `+`-prefixed phones safely quoted as `'+91...`, and Col J `Payment Status` = `Pending Screenshot` dropdown).

### Test Run B — Owner Kitchen Controls Live Demo (Passcode-Protected & Server-Synced)
Walk the owner through how she securely controls her kitchen capacity and daily menu herself (customers cannot access it):
1. Open **<http://localhost:4200/lacreme/kitchen>** directly (note that there is no link to it on `/lacreme` and no controls are shown before sign-in). Enter `ORCHBIZ_KITCHEN_PASSCODE` from your local `.env` and tap **Unlock Kitchen Controls**.
2. **Customize per-item daily caps (saved live to PostgreSQL):**
   - Pick a date at the top (**Baking / Delivery Date**, defaults to tomorrow) and review the live date summary meter.
   - On *The Brookie*, tap `+` on **Default Daily Cap** (`8 → 9`) to raise its standard daily batch limit.
   - On *Matilda Cake*, tap **Cap Full** for the selected date to close just *Matilda Cake* for tomorrow (leaving all other items open!), or use `−1` / `+1` / **Use Default** for date-specific overrides (e.g., higher batch counts for weekends or busy dates).
3. **Choose which items appear on the pre-order menu:**
   - Tap **Hide from Menu** on an item she isn't baking that day (e.g., *Red Velvet Cookie Tin*) or toggle **Mark Sold Out / Mark Available**.
   - Edit a ₹ price inline, or tap **+ Add Item** to create a quick seasonal item with its own **Daily Cap** (and optional photo URL).
4. Tap **← View Customer Page** to show the changes live (also works in a separate incognito/phone browser because changes persist in PostgreSQL):
   - *The Brookie* reflects the updated daily cap, *Matilda Cake* shows **Sold Out** for tomorrow without blocking other items, the hidden item is gone from the menu, and each item's `+` stepper stops at its remaining daily batch cap.
5. *(Optional — Blackout / Closed Day demo)* Re-open `/lacreme/kitchen`, tap **Mark Whole Date Full**, and switch back to the customer page to show the red **Slots Full** banner and disabled checkout button blocking any excess orders for that date.
6. Tap **Reset Default Menu** inside **Owner Kitchen Controls** to restore the clean starting menu and batch counts, and tap **Lock Controls** to sign out.

### Test Run C — Repeat Order (`dedupeWindowHours = 0`) & Self Pick-Up
1. Click **Place Another Pre-Order**, select **Self Pick-Up / Own Delivery** (Saved Address Picker, Maps Link & Flat/Floor inputs hide), pick `Matilda Cake (₹680)`, and submit with the **same email and phone**.
2. Confirm a **second** email arrives and a **second** row appends with `Maps Link & Floor` = `Self Pick-Up / Own Delivery`.

### Test Run D — Generic Tenant Dry-Run Safety Check *(Optional)*
Run `.\tools\local-stack.bat smoke` and confirm `smoke-test-tenant` hits `Dry-run or ignored (logged only)` (no email sent, no Sheet row appended).

### Pre-Demo Cleanup & Screenshots
1. In **Owner Kitchen Controls** (`/lacreme/kitchen`), click **Reset Default Menu** so the menu and per-item daily caps start cleanly, then click **Lock Controls**.
2. Delete your test rows from `La Crème Daily Orders` before the client call.
3. Capture screenshots at `390×844`:
   - Top hero + Live Daily Stock banner + menu with per-item remaining counts & Sold Out item
   - Cart Items + Order Instructions + Saved Delivery Addresses modal + Expandable Total Bill (₹0 gateway fees) + Sticky Checkout Bar
   - **Owner Kitchen Controls** (`/lacreme/kitchen`) showing per-item default caps, per-date overrides (`Cap Full`), and Show/Hide menu toggles
   - On-page confirmation card (Order ID + UPI + WhatsApp CTA)
   - Branded email in Gmail mobile view
   - Pre-filled WhatsApp compose screen
   - `La Crème Daily Orders` Google Sheet with `Pending Screenshot` → `UPI Verified` dropdown

---

## Step 8 — Troubleshooting Quick Reference

| Symptom | Fix |
|---|---|
| Page says La Crème contact details are unavailable | Complete Step 2 (`contact.json`) and reload `/lacreme`. |
| Browser shows `403` ("Pre-orders for La Crème are not enabled") | Run `.\tools\local-stack.bat register-lacreme-tenant`. |
| Menu items or daily caps look modified from a previous rehearsal | Open `/lacreme/kitchen`, unlock with `ORCHBIZ_KITCHEN_PASSCODE`, and click **Reset Default Menu**. |
| `/lacreme/kitchen` says Kitchen Controls are not enabled on this server | Set `ORCHBIZ_KITCHEN_PASSCODE` in `.env` (or Render env vars) and recreate/restart `lead-api`. |
| `inspect` shows `notification=PENDING` or `FAILED` | Ensure only one n8n workflow uses `orchbiz/lead-events`, it is **Active**, and `X-OrchBiz-Token` matches `LEAD_EVENTS_WEBHOOK_TOKEN` in `.env`. |
| Email lands in Spam or SMTP rejects `from` | Set `CONFIG.tenantOverrides.lacreme.fromAddress` in **Validate and render** to match your SMTP credential's email account. |
| Google Sheets node errors on tab name or ID | Confirm the tab name is literally `La Crème Daily Orders` (with `è`) and `documentId` is the raw Spreadsheet ID (not the full URL). |
| Phone shows `#ERROR!` in Google Sheets | Re-run `node tools\prepare-lacreme-demo.js --force` and re-import; current workflow quotes `+`-leading phone numbers as `'+91...`. |

---

## Next Step — Going Live for a 14-Day Free Trial

Once the client approves a 14-day pilot:
1. Use **[lacreme-client-pitch-and-discovery-playbook.md](lacreme-client-pitch-and-discovery-playbook.md)** during the call to confirm their AirMenus/UPI workflow and position the unified branded website.
2. Collect all required photos, menu items, daily caps, and contact details using **[lacreme-14-day-trial-prerequisites.md](lacreme-14-day-trial-prerequisites.md)**.
3. Follow the zero-cost cloud hosting blueprint in **[lacreme-14-day-free-trial-deployment.md](lacreme-14-day-free-trial-deployment.md)** (Neon Free + Render Free + n8n Cloud 14-day trial + Vercel Hobby).
