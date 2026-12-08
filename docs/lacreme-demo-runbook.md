# La Crème Christmas Pre-Order Demo — Setup & Live Demo Runbook

This runbook wires the `/lacreme` mobile-first pre-order page into the OrchBiz Lead API (`tenantId: "lacreme"`), n8n branded HTML email confirmation (live SMTP), and the **"La Crème Daily Orders"** Morning Baking Checklist Google Sheet.

---

## Before the Demo: Prepare the Contact Details Once

The website and workflow use the same local, git-ignored contact file. On each demo device,
create it if it does not exist:

```powershell
$contactDir = 'catalogue\websites\business-landing-page\template\public\assets\demos\lacreme'
New-Item -ItemType Directory -Force -Path $contactDir | Out-Null
$contactFile = Join-Path $contactDir 'contact.json'
if (-not (Test-Path $contactFile)) {
  Copy-Item 'tools\lacreme-demo.config.example.json' $contactFile
}
```

Edit `contact.json` with the owner's name, greeting name, UPI number and payee, and WhatsApp
number including its country code (digits only). Then prepare the workflow **before** the demo:

```powershell
node tools\prepare-lacreme-demo.js
```

This writes `.lacreme-demo\notify-business-owner.configured.workflow.json`, which remains in
`live` mode. Re-running with `--force` replaces that generated file. An already-imported n8n
workflow is not changed automatically; use the generated file for a new import and configure
its sender, sheet, and credentials as described below. If the contact file changes later,
regenerate the workflow with `--force` and re-import it before using the updated details.

Both local files are ignored by Git. The contact details are nevertheless visible to anyone
who can access the demo website or customer emails; never put passwords or API credentials
in the contact file. Git history and other branches are not cleaned by these changes.

---

## 1. Start the Local OrchBiz Stack & Register `lacreme`

From the repository root in PowerShell:

```powershell
# 1) Start PostgreSQL + n8n (http://localhost:5678) + Lead API (http://localhost:8080)
.\tools\local-stack.bat up

# 2) Register tenant "lacreme" (dedupeWindowHours = 0 so repeat demo orders trigger fresh emails & sheet rows)
.\tools\local-stack.bat register-lacreme-tenant
```

- `register-lacreme-tenant` sends raw UTF-8 JSON bytes (`Invoke-PutJsonUtf8`) so `La Crème` registers cleanly on Windows PowerShell 5.1.

Verify the tenant is registered:

```powershell
.\tools\local-stack.bat inspect
```

---

## 2. Create the "La Crème Daily Orders" Google Sheet (Morning Baking Checklist)

1. Create a new Google Sheet named **La Crème — Morning Baking Checklist**.
2. Rename the first tab to exactly: **`La Crème Daily Orders`**.
3. Paste the header row in **Row 1** (`A1:J1`) — or import `docs/lacreme-daily-orders-template.csv`:

   | A | B | C | D | E | F | G | H | I | J |
   |---|---|---|---|---|---|---|---|---|---|
   | `Order ID` | `Created At` | `Delivery Date & Slot` | `Customer Name` | `Phone` | `Items` | `Total` | `Gift Note` | `Maps Link & Floor` | `Payment Status` |

4. **Add the Payment Status dropdown (`J2:J500`)**:
   - Select column `J2:J500` → **Insert → Dropdown** (or **Data → Data validation → Add rule**).
   - Choose **Dropdown** with options:
     - `Pending Screenshot` (amber/gold pill)
     - `UPI Verified` (forest green pill)
     - `Dispatched` (slate/blue pill)
   - Click **Done**. Every new row appended by n8n defaults to `Pending Screenshot` and automatically renders as a live status dropdown!
5. *(Optional 5-second auto-formatter)* Open **Extensions → Apps Script**, paste and run:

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

6. Copy the **Spreadsheet ID** from the browser URL:
   `https://docs.google.com/spreadsheets/d/<COPY_THIS_ID>/edit`

---

## 3. Import & Activate the n8n Workflow

1. Open n8n at **<http://localhost:5678>**.
2. Import **`.lacreme-demo\notify-business-owner.configured.workflow.json`** prepared above (replace/deactivate any older copy using the same `orchbiz/lead-events` webhook path). The tracked blueprint does not contain contact details and cannot send a La Crème confirmation until configured.
3. Bind the three credentials:
   - **Lead event webhook** → Header Auth (`X-OrchBiz-Token` = `LEAD_EVENTS_WEBHOOK_TOKEN` from `.env`)
   - **Email confirmation (SMTP)** → your active SMTP credential (e.g., Gmail App Password SMTP)
   - **Append to La Crème Daily Orders** → your Google Sheets OAuth2 credential
4. Configure two fields in the imported workflow:
   - In **Validate and render** (`CONFIG.tenantOverrides.lacreme.fromAddress`): replace `orchbiz-staging@example.com` with your verified SMTP sender email (e.g., `La Crème Pre-Orders <your-gmail@gmail.com>`).
   - In **Append to La Crème Daily Orders**: replace `REPLACE_WITH_GOOGLE_SHEET_ID` with the Spreadsheet ID from Step 2.
5. **Save** and toggle the workflow **Active / Published**.

> **Note:** Dry-run is already disabled for `tenantId === 'lacreme'` (`mode: 'live'`), while all other tenants remain safely gated in `dry-run`.

---

## 4. Launch the Mobile-First `/lacreme` Pre-Order Page

In a second terminal:

```powershell
Set-Location .\catalogue\websites\business-landing-page\template
npm start
```

Open **<http://localhost:4200/lacreme>** (or toggle Chrome DevTools mobile view `390 × 844` for screenshots and live demo!).

---

## 5. End-to-End Verification Checklist (Before the Client Call)

1. Confirm the page opens with `#0B3B24` forest green & `#D4AF37` gold theme, **Daily Slots Remaining** banner (`6 of 10 baking slots left for tomorrow`), curated menu items (`Christmas Special Box`, `The Brookie – ₹850`, `Classic Nutella Scoopie – ₹850`, `Matilda Cake – ₹680`, `Red Velvet Cookie Tin – ₹850`), and disabled out-of-stock state (`Kinder Bueno Tub`).
2. Add items, verify live total in `₹`, fill your own email & WhatsApp phone number, paste a Google Maps link + Flat/Floor/Landmark, and add a Christmas gift note.
3. Verify the 3-point third-party courier delivery notice appears right above the submit button.
4. Click **Reserve Baking Slot · ₹…**:
   - **On-page confirmation** renders immediately with unique `Order ID`, the configured UPI number and payee, Copy button, and pre-filled One-Tap WhatsApp CTA to the configured number.
   - **Within ~5–10 seconds**, the dark green & gold branded confirmation email lands in your inbox with the Order ID, itemized total, UPI instructions, One-Tap WhatsApp button, and 3-point delivery notice.
   - **In Google Sheets**, a new row appears in `La Crème Daily Orders` with all 10 columns populated (`Items` in Col F, `Total` in Col G, `+`-prefixed phone numbers safely quoted as `'+91...` so Sheets doesn't treat them as formulas, and `Payment Status` in Col J set to `Pending Screenshot`).

---

## Related Guides

- **Personal-device verification checklist:** [personal-device-lacreme-verification.md](personal-device-lacreme-verification.md)
- **Zero-cost 14-day live production trial deployment:** [lacreme-14-day-free-trial-deployment.md](lacreme-14-day-free-trial-deployment.md)
