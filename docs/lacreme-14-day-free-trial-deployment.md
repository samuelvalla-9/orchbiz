# La Crème — 14-Day Free After-Hours Pre-Order Trial Deployment Guide (₹0 / \$0 Cost)

This guide shows how to deploy **Stage 1: a dedicated, public, mobile-friendly After-Hours Pre-Order Link** for La Crème for a **14-day free proof-of-value trial at ₹0 / \$0 hosting cost**, running **alongside** their existing `airmenus.in/lacreme` daytime setup while keeping full operator control of the infrastructure until paid work is agreed.

> **Goal (3-Stage Path):**
> - **Stage 1 — 14-Day Free Trial (₹0):** Share a clearly labeled **After-Hours Pre-Order Link (open after 10:30 PM when the store is closed)** in Instagram bio / Stories for 14 days without confusing daytime same-day buyers or cannibalizing her paid AirMenus subscription. Capture real after-hours pre-orders with server-backed per-item daily caps, send branded confirmation emails, and populate the Morning Baking Checklist Google Sheet.
> - **Stage 2 — Ongoing Paid After-Hours Pre-Order Service (Immediately After the 14-Day Trial, Alongside AirMenus):** Once the trial proves ROI, move this exact After-Hours Pre-Order service onto dedicated paid production hosting (custom domain + branded email + reliable VPS) and continue running it **alongside AirMenus** for the rest of her AirMenus contract.
> - **Stage 3 — Complete Unified Branded Website (Specifically After Her AirMenus Contract Expires):** Once her AirMenus contract expires, expand the exact same codebase to add daytime same-day ordering alongside after-hours pre-orders in one unified La Crème website with **zero code rewrite**.

> Production deployment still requires Gate 2 approval and explicit operator execution. This
> guide does not authorize deployment or live external messages.

---

## 1. Zero-Cost 14-Day Architecture (Full OrchBiz Stack)

Every layer uses legitimate free tiers (no paid plans required for 14 days) and preserves the exact OrchBiz architecture:

| Layer | Free Service | Cost (14 Days) | Role |
|---|---|---|---|
| **Frontend (`/lacreme`)** | **Vercel (Hobby)** or **Cloudflare Pages** | **\$0** | Serves static Angular app over HTTPS (`https://lacreme-preorder.vercel.app`), redirects `/` → `/lacreme`, and proxies `/api/*` to Lead API |
| **Database** | **Neon.tech (Free)** or **Supabase (Free)** | **\$0** | Managed PostgreSQL 16 for `lead-api` tables (`tenants`, `leads`, `lead_events`) |
| **Lead API** | **Render.com (Free Web Service)** | **\$0** | Runs `platform/lead-api/Dockerfile` directly from GitHub |
| **Keep-Warm Ping** *(optional)* | **UptimeRobot (Free)** or **cron-job.org** | **\$0** | Pings `/actuator/health` every 10 min so Render Free doesn't cold-start for after-hours customers |
| **Workflow Engine** | **n8n Cloud (14-Day Free Trial)** | **\$0** | Runs `notify-business-owner.workflow.json` 24/7 over HTTPS with zero local laptop dependency |
| **Transactional Email** | **Gmail SMTP (App Password)** | **\$0** | Sends up to 500 branded HTML confirmation emails/day |
| **Morning Baking Sheet** | **Google Sheets** | **\$0** | Live Google Sheet with two tabs (`"La Crème Daily Orders"` + `"Custom Cake Enquiries"`) shared with the owner as Editor |

> **Why not run from your laptop with a tunnel?** Customers browse Instagram at 11:30 PM–1:00 AM. If your laptop sleeps, orders fail. The cloud stack above stays online 24/7 for all 14 days at **\$0**.

---

## 2. Pre-Launch Prerequisites & Alignment With the Owner

Before giving the owner a public URL for real customers, complete the full checklist in **[lacreme-14-day-trial-prerequisites.md](lacreme-14-day-trial-prerequisites.md)** (menu item photos, logo, final menu & prices, daily order caps, lead times, payment/WhatsApp/Gmail details, and ready-to-send WhatsApp request message). Update default menu & caps in `catalogue/websites/business-landing-page/template/src/app/lacreme-preorder/lacreme-kitchen.store.ts` (or live via **Owner Kitchen Controls** at `/lacreme/kitchen`), delivery slots in `lacreme-preorder.ts`, and contact details in the ignored `contact.json` file described in the [setup and demo guide](lacreme-setup-and-demo-guide.md):

1. **Menu item photos & final menu items, descriptions, exact ₹ prices & per-item daily batch caps** (`DEFAULT_MENU_ITEMS` with `dailyCap` per item).
2. **Delivery/pick-up time windows** (`DELIVERY_SLOTS`).
3. **UPI number & payee name** and **WhatsApp number**, configured in the ignored contact file.
4. **The owner's Gmail address** (to share the `"La Crème Daily Orders"` Google Sheet as Editor).

---

## 3. Step-by-Step Zero-Cost Production Deployment

### Step A — Create Free PostgreSQL Database (Neon)

1. Sign up at **<https://neon.tech>** (Free plan, no credit card).
2. Create a project named `orchbiz-lacreme-trial` (region: **Singapore / ap-southeast-1** — lowest latency to Visakhapatnam).
3. Copy your database connection details:
   - Host: `<host>.aws.neon.tech`
   - Database: `neondb` (or `orchbiz`)
   - Username & Password
4. Build the JDBC URL for Spring Boot:
   ```text
   jdbc:postgresql://<host>.aws.neon.tech/<dbname>?sslmode=require
   ```
   *(Flyway in `lead-api` automatically creates all tables on first boot.)*

---

### Step B — Start 14-Day Free Trial on n8n Cloud & Activate Workflow

1. Sign up at **<https://n8n.io>** → **Start 14-day free trial** (matches your exact 14-day client trial window).
2. Prepare the ignored contact file and workflow using the [setup and demo guide](lacreme-setup-and-demo-guide.md), then import **`.lacreme-demo\notify-business-owner.configured.workflow.json`**.
3. Create & bind the 3 credentials inside n8n Cloud:
   - **Header Auth** (`LEAD_EVENTS_WEBHOOK_HEADER_REF`):
     - Name: `X-OrchBiz-Token`
     - Value: generate a random 40-character token (save it for Step C as `LEAD_EVENTS_WEBHOOK_TOKEN`).
   - **SMTP** (`SMTP_CREDENTIAL_REF`):
     - Host: `smtp.gmail.com` · Port: `465` (SSL/TLS) · User: your Gmail · Password: a 16-char **Google App Password** (Google Account → Security → 2-Step Verification → App passwords).
   - **Google Sheets OAuth2** (`GOOGLE_SHEETS_OAUTH2_REF`):
     - Click **Sign in with Google** directly in n8n Cloud (1-click OAuth—no manual Google Cloud Console setup needed on n8n Cloud!).
4. Create the Google Sheet **`La Crème — Morning Baking Checklist`** with **two tabs** at the bottom — Tab 1: **`La Crème Daily Orders`** (11 columns + `Payment Status` dropdown on `K2:K500`) and Tab 2: **`Custom Cake Enquiries`** (11 columns + `Status` dropdown on `K2:K500`) — using the one-click Apps Script in [lacreme-setup-and-demo-guide.md](lacreme-setup-and-demo-guide.md) Step 4. *(Phone numbers starting with `+` are automatically prefixed with `'` by the n8n workflow so Google Sheets never treats them as formulas.)*
   - **Share the sheet with the owner's Gmail as `Editor`** (keep **yourself as Owner** during the 14-day trial).
5. In the imported n8n workflow:
   - Open **Validate and render** → set `CONFIG.tenantOverrides.lacreme.fromAddress` to `La Crème Pre-Orders <your-gmail@gmail.com>` and set `CONFIG.tenantOverrides.lacreme.ownerAlertEmail` to the owner's Gmail (for instant Custom Cake Enquiry alerts with a 1-tap WhatsApp reply link to the customer).
   - Bind your SMTP credential on both **Email confirmation (SMTP)** and **Email Owner Alert (SMTP)**.
   - Open **both** Google Sheets nodes (**Append to La Crème Daily Orders** and **Append to Custom Cake Enquiries**) → paste your Google **Spreadsheet ID** in each.
6. **Save** and toggle the workflow **Active**.
7. Open the **Lead event webhook** node → copy its **Production URL**:
   ```text
   https://<your-workspace>.app.n8n.cloud/webhook/orchbiz/lead-events
   ```

---

### Step C — Deploy OrchBiz Lead API on Render (Free)

1. Sign up at **<https://render.com>** (Free tier) and connect your GitHub repository (`samuelvalla-9/orchbiz`).
2. Click **New → Web Service**:
   - **Branch:** `LC_Pitch` (or `main` once merged)
   - **Root Directory:** `platform/lead-api`
   - **Runtime:** `Docker` (auto-detects `platform/lead-api/Dockerfile`)
   - **Region:** `Singapore`
   - **Instance Type:** `Free`
3. Set these **Environment Variables** in Render (generate strong 40-char secrets for the tokens):

   | Variable | Value |
   |---|---|
   | `PORT` | `8080` |
   | `FORWARD_HEADERS_STRATEGY` | `framework` |
   | `DB_URL` | `jdbc:postgresql://<host>.aws.neon.tech/<dbname>?sslmode=require` |
   | `DB_USERNAME` | `<neon-user>` |
   | `DB_PASSWORD` | `<neon-password>` |
   | `ORCHBIZ_ADMIN_TOKEN` | `<random-40-char-admin-token>` |
   | `ORCHBIZ_KITCHEN_PASSCODE` | `<owner-kitchen-passcode>` *(private passcode for `/lacreme/kitchen`; never shared with customers)* |
   | `LEAD_EVENTS_WEBHOOK_URL` | `https://<your-workspace>.app.n8n.cloud/webhook/orchbiz/lead-events` |
   | `LEAD_EVENTS_WEBHOOK_TOKEN` | `<same-40-char-token-from-n8n-Step-B>` |
   | `ORCHBIZ_ALLOWED_ORIGINS` | `https://lacreme-preorder.vercel.app` *(update with exact URL from Step D)* |
   | `ORCHBIZ_RATE_LIMIT_PER_MINUTE` | `30` |

4. Deploy and wait until `https://<your-service>.onrender.com/actuator/health` returns `{"status":"UP"}`.
5. Register the `lacreme` tenant against your live Render URL from PowerShell:

   ```powershell
   $adminToken = '<your-ORCHBIZ_ADMIN_TOKEN>'
   $apiBase = 'https://<your-service>.onrender.com'
   $contact = Get-Content 'catalogue\websites\business-landing-page\template\public\assets\demos\lacreme\contact.json' -Raw -Encoding UTF8 | ConvertFrom-Json
   $json = @{
     displayName       = 'La Crème by ' + $contact.ownerName
     requiredFields    = @('full_name', 'email', 'phone', 'items_summary', 'total_inr', 'delivery_date', 'delivery_slot')
     emailField        = 'email'
     phoneField        = 'phone'
     dedupeWindowHours = 0
     active            = $true
     allowedIntents    = @('after-hours-preorder', 'custom-order', 'delivery-question', 'other')
   } | ConvertTo-Json -Depth 6
   $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($json)

   Invoke-RestMethod -Method Put `
     -Uri "$apiBase/api/admin/tenants/lacreme" `
     -Headers @{ Authorization = "Bearer $adminToken" } `
     -ContentType 'application/json; charset=utf-8' `
     -Body $bodyBytes
   ```

6. *(Recommended for smooth late-night orders)* Add a free monitor on **<https://cron-job.org>** or **<https://uptimerobot.com>** to `GET https://<your-service>.onrender.com/actuator/health` every **10 minutes** so Render Free stays warm and responds in <1 second instead of cold-starting for 30–40 seconds.

---

### Step D — Deploy Frontend on Vercel (Free) With Clean URL & API Proxy

Using Vercel's rewrite rules keeps `/api/leads` **same-origin** (zero CORS issues, zero Angular code edits) and redirects `/` straight to `/lacreme` so the owner gets a short, clean link for Instagram.

1. Create a temporary deployment folder or commit `vercel.json` inside `catalogue/websites/business-landing-page/template/vercel.json`:

   ```json
   {
     "redirects": [
       { "source": "/", "destination": "/lacreme", "permanent": false }
     ],
     "rewrites": [
       {
         "source": "/api/:path*",
         "destination": "https://<your-service>.onrender.com/api/:path*"
       },
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```

2. Sign in at **<https://vercel.com>** (Hobby plan, \$0) → **Add New Project** → import `samuelvalla-9/orchbiz`:
   - **Branch:** `LC_Pitch` (or `main`)
   - **Root Directory:** `catalogue/websites/business-landing-page/template`
   - **Framework Preset:** `Angular`
   - Set the project environment variable `LACREME_CONTACT_JSON` to the complete contents of the ignored `contact.json`. The site serves these details publicly, so do not include passwords or API credentials.
   - **Build Command:** `node -e "const fs=require('fs');const config=JSON.parse(process.env.LACREME_CONTACT_JSON);fs.mkdirSync('public/assets/demos/lacreme',{recursive:true});fs.writeFileSync('public/assets/demos/lacreme/contact.json',JSON.stringify(config))" && npm run build`
   - **Output Directory:** `dist/orchbiz-website-template/browser`
   - A build from Git alone does not include the ignored contact file; the environment variable and build step above are required for `/lacreme`.
3. Deploy and set your Project Name to something clean like `lacreme-preorder` → gives you:
   **`https://lacreme-preorder.vercel.app`**
4. Go back to Render → update `ORCHBIZ_ALLOWED_ORIGINS` to `https://lacreme-preorder.vercel.app` (no trailing slash) and redeploy if changed.

---

### Step E — Live Production Smoke Test (Before Handing the Link to the Owner)

Open **`https://lacreme-preorder.vercel.app`** on **your actual phone (mobile data / Wi-Fi)**:
1. Confirm it redirects cleanly to `/lacreme` with HTTPS padlock, dark green & gold branding, per-item daily remaining stock badges, and zero zoom/overflow.
2. Open `https://lacreme-preorder.vercel.app/lacreme/kitchen` (Owner Kitchen Controls):
   - Confirm that the public `/lacreme` customer page has **no** Kitchen Controls button in the footer and `/lacreme/kitchen` prompts for the **Owner Passcode** (zero menu controls visible until unlocked).
   - Enter your `ORCHBIZ_KITCHEN_PASSCODE`, confirm per-item daily caps, date overrides, and Show/Hide menu toggles render cleanly on mobile, then click **Publish Live Menu Now** (or **Reset Default Menu**) so PostgreSQL holds the live menu & caps before testing checkout.
3. Submit 1 real test pre-order using **your own email**:
   - [ ] Confirmation card loads with Order ID, the configured UPI details, Copy button, and WhatsApp CTA.
   - [ ] Branded confirmation email arrives in your phone's Gmail app within ~10 seconds.
   - [ ] Tapping **Send Payment Screenshot on WhatsApp →** opens WhatsApp cleanly on mobile with all fields pre-filled.
   - [ ] Row appears in `"La Crème Daily Orders"` Google Sheet with all 11 columns (`Maps Link` in Col I, `Floor Details` in Col J, and `Pending Screenshot` dropdown in Col K).
4. Submit 1 quick test **Custom Cake Enquiry** on the **Custom Cakes** tab and verify the confirmation email (no UPI ask), WhatsApp reference-photo button, and new row in Tab 2 (`Custom Cake Enquiries`).
5. Delete your test rows from both Google Sheet tabs (and click **Reset Day Bookings** for tomorrow in `/lacreme/kitchen` so real customers start with full stock), then send:
   - Her live pre-order link: `https://lacreme-preorder.vercel.app`
   - Her private Owner Kitchen Controls link + passcode: `https://lacreme-preorder.vercel.app/lacreme/kitchen` *(keep private — not linked from the customer page and locked behind `ORCHBIZ_KITCHEN_PASSCODE`)*
   - Her Morning Baking Checklist Google Sheet link
   - Ready-to-use Instagram bio / Story framing that keeps the link focused strictly on after-hours pre-orders and protects her AirMenus investment:
     - *"Same-day orders (store hours): [existing AirMenus link]"*
     - *"After-hours Pre-Orders (after 10:30 PM when store is closed · reserve tomorrow's fresh bake): [Pre-Order Link]"*

---

## 4. Managing the 14-Day Trial & Transitioning to Ongoing Paid Service

### Day 1 — Set Clear Expectations Upfront
Send a short WhatsApp/email note confirming the trial terms:
- Free 14-day pilot from **Day 1 to Day 14** focused specifically on **after-hours pre-orders (when the store/AirMenus is closed after 10:30 PM)**.
- Runs **alongside** `airmenus.in/lacreme` — zero disruption to daytime orders and zero wasted AirMenus subscription value.
- You own and host the system during the trial; on **Day 12**, you'll review the real after-hours order numbers together to transition into the **ongoing paid After-Hours Pre-Order service alongside AirMenus** (with the option to upgrade into a **complete unified website** specifically when her AirMenus contract expires).

### Day 12 — Pull Concrete ROI Numbers (Before Trial Ends)
Query her real trial orders from PostgreSQL via PowerShell:

```powershell
Invoke-RestMethod `
  -Uri "https://<your-service>.onrender.com/api/admin/tenants/lacreme/leads?limit=200" `
  -Headers @{ Authorization = "Bearer <your-ORCHBIZ_ADMIN_TOKEN>" }
```

Summarize 4 concrete metrics for your Day-12 check-in call:
1. **Total pre-orders & revenue (₹)** captured through the pre-order link.
2. **Inactive / after-hours orders (10:30 PM – opening IST)** — revenue that AirMenus would have blocked completely.
3. **Fees & markups avoided** — merchant Razorpay/AirMenus deductions saved (plus up to ₹42.50 per ₹850 item for customers if direct WhatsApp orders don't carry the +5% AirMenus checkout markup).
4. **Time saved & kitchen protection** — per-item daily batch caps + structured Morning Baking Sheet + pre-filled WhatsApp screenshots instead of manual DM tracking.

### Day 14 — Clean Sunset Switch (If She Doesn't Upgrade Yet)
Because you retain ownership of the infrastructure, pausing on Day 14 takes 10 seconds and **never loses her Sheet data**:

1. **Disable submissions on `lacreme`** (keeps existing data intact; visitors see a clean paused notice):
   ```powershell
   $contact = Get-Content 'catalogue\websites\business-landing-page\template\public\assets\demos\lacreme\contact.json' -Raw -Encoding UTF8 | ConvertFrom-Json
   $json = @{
     displayName = 'La Crème by ' + $contact.ownerName
     active      = $false
   } | ConvertTo-Json -Depth 6
   $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($json)

   Invoke-RestMethod -Method Put `
     -Uri "https://<your-service>.onrender.com/api/admin/tenants/lacreme" `
     -Headers @{ Authorization = "Bearer <your-ORCHBIZ_ADMIN_TOKEN>" } `
     -ContentType 'application/json; charset=utf-8' `
     -Body $bodyBytes
   ```
2. **Deactivate** the workflow in n8n Cloud (before the 14-day trial expires so there are zero billing surprises).
3. *(Optional)* Pause/delete the Render Free service and Vercel deployment; export a CSV copy of her Google Sheet as a goodwill gesture.

---

## 5. Post-Trial Roadmap — Ongoing After-Hours Service (Stage 2) & Unified Website After AirMenus Expires (Stage 3)

Once the owner approves continuing after the 14-day trial, **do not push her to drop AirMenus early**. Move this exact **After-Hours Pre-Order service** onto dedicated production hosting (~₹500–₹800/month total infra cost, covered by your monthly retainer) so it runs reliably **alongside AirMenus** until her AirMenus contract expires. Then, **specifically after her AirMenus contract expires**, enable live same-day ordering on the exact same codebase to launch one unified La Crème website with zero rewrite:

| Component | Stage 1: 14-Day Free Trial (₹0) | Stage 2: Ongoing Paid After-Hours Service (Alongside AirMenus) | Stage 3: Complete Unified Website (After AirMenus Contract Expires) |
|---|---|---|---|
| **Scope & Positioning** | Free 14-day After-Hours Pre-Order Link (10:30 PM+) running alongside AirMenus | **Dedicated production After-Hours Pre-Order service** running cleanly alongside AirMenus until her AirMenus contract expires | **Complete single branded website:** live same-day ordering during store hours + automatic after-hours pre-orders in the exact same link (replaces AirMenus) |
| **Domain & Branding** | `lacreme-preorder.vercel.app` | Custom subdomain (`preorder.lacremevizag.in`) + branded sender (`orders@lacremevizag.in` with SPF/DKIM/DMARC) | Primary custom domain (`order.lacremevizag.in`) + branded sender (`orders@lacremevizag.in`) |
| **Backend & n8n** | Render Free + n8n Cloud 14-day trial | Single dedicated VPS (e.g., Hetzner/DigitalOcean/Hostinger ~\$5/mo) running OrchBiz's `docker-compose.yml` (PostgreSQL + `lead-api` + self-hosted n8n + Caddy/Nginx HTTPS) | Same dedicated VPS & OrchBiz stack (zero rebuild) |
| **Database & Backups** | Neon Free | PostgreSQL with automated nightly `pg_dump` backups | Same PostgreSQL + customer order history & drop lists |
| **Real-Time Per-Item Caps & Menu Sync** | Passcode-protected Owner Kitchen Controls (`/lacreme/kitchen`), backed by `lead-api` + Neon PostgreSQL so owner edits and order stock counts sync live across all customer phones | Same passcode-protected Owner Kitchen Controls on dedicated VPS PostgreSQL | Expanded Owner Kitchen Controls covering both daytime same-day stock and after-hours pre-order caps |
| **Notifications** | Gmail SMTP (customer confirmation) | Dedicated transactional SMTP (Resend / Postmark / Brevo) + instant owner alert copy on every new order | Same transactional SMTP + optional Razorpay/WhatsApp Business add-ons |

---

## Related Guides

- **Client discovery & 3-stage AirMenus pitch playbook:** [lacreme-client-pitch-and-discovery-playbook.md](lacreme-client-pitch-and-discovery-playbook.md)
- **Local setup, verification & live demo guide:** [lacreme-setup-and-demo-guide.md](lacreme-setup-and-demo-guide.md)
- **14-day trial pre-deployment prerequisites:** [lacreme-14-day-trial-prerequisites.md](lacreme-14-day-trial-prerequisites.md)
