# La Crème — 14-Day Free Trial Pre-Deployment Prerequisites

Complete this checklist **before** deploying the 14-day free production trial described in [lacreme-14-day-free-trial-deployment.md](lacreme-14-day-free-trial-deployment.md). Collecting every item upfront avoids mid-trial edits, broken images, wrong prices, or unconfirmed delivery policies.

> **Privacy & Repo Hygiene:** Keep real owner names, phone numbers, UPI IDs, and Gmail addresses **out of Git**. Store business contact/UPI values only in the git-ignored local `contact.json` file (created from `tools/lacreme-demo.config.example.json`) and private deployment environment variables.

---

## 1. Visual & Brand Assets Needed From the Owner

| Asset | Required? | Recommended Spec | Notes |
|---|---|---|---|
| **Menu Item Photos** (1 photo per active pre-order item) | **Strongly Recommended** | Square (`1:1`) or `4:3`, **≥ 800 × 800 px**, JPG/WebP, < 500 KB each, bright natural lighting, **no watermarks / no text overlays** | Placed under `catalogue/websites/business-landing-page/template/public/assets/demos/lacreme/images/<item-slug>.jpg` and wired into `imageUrl` in `lacreme-kitchen.store.ts` (or added live via Owner Kitchen Controls). |
| **Bakery Logo / Crest** | Optional | Transparent PNG or SVG (gold/cream on transparent background) | Used in the hero header and confirmation email if preferred over the typographic script wordmark. |
| **Featured / Packaging Photo** | Optional | Landscape (`16:9` or `4:3`, ≥ 1200 px wide) | Optional banner or social preview (`og:image`) when the link is shared on Instagram Stories or WhatsApp. |

**Photo Tips to Share With the Owner:**
- Send photos as **"Document" on WhatsApp** (or via Google Drive folder) so WhatsApp does not compress them into blurry thumbnails.
- Label each file with the menu item name (e.g., `brookie.jpg`, `matilda-cake.jpg`, `signature-box.jpg`).
- Let us know which items are **100% eggless / vegetarian** (or if any item contains egg, nuts, dairy, or alcohol) so badges and allergen notes are accurate.

---

## 2. Final Pre-Order Menu & Pricing

Confirm the exact list of items to launch on Day 1 (remember: the owner can also **show/hide items, mark items Sold Out, edit existing item names/descriptions/photos/prices/caps inline, or add seasonal items** anytime via her private passcode-protected **Owner Kitchen Controls** at `/lacreme/kitchen`, which is not linked from the customer page):

- [ ] **Exact Item Names** (as customers know them on Instagram)
- [ ] **Short 1-Line Descriptions & Weight / Tin Size** (e.g., *"350g gold tin"*, *"Serves 4–6"*)
- [ ] **Exact Menu Prices in ₹** (confirm whether prices are final / tax-inclusive — remember there is ₹0 payment gateway markup)
- [ ] **Badges / Tags** (e.g., *Signature Box*, *Bestseller*, *Popular*, *Limited Batch*, *Eggless*)
- [ ] **Per-Order Max Quantity** per item (e.g., max 4 tins per customer)
- [ ] **Initial Availability** (which items are **Live**, **Sold Out**, or **Hidden** for Day 1)
- [ ] **Order Instructions & Gift Note Policy** — confirm whether handwritten gift cards and special instructions (e.g., *"less sweet"*, *"cutlery"*) are offered free or with any note
- [ ] **Custom Celebration Cake Options** — confirm her preferred options for the **Custom Cakes** enquiry form (occasions, weight tiers starting from `1 kg`, preset flavours plus the free-text custom flavour input when `"Custom / Discuss with Baker"` is selected, dietary options, minimum lead time e.g. 2–3 days notice, and whether any extra question should be added before she discusses pricing on WhatsApp)

---

## 3. Per-Item Daily Kitchen Caps, Lead Time & Delivery Windows

These settings protect the kitchen from accepting more batches of any item than it can freshly bake:

- [ ] **Per-Item Daily Batch Caps** (e.g., `6` Signature Tasting Boxes/day, `8` Brookies/day, `6` Matilda Cakes/day, `5` Red Velvet Cookie Tins/day — each item has its own customizable default daily cap and per-date override in **Owner Kitchen Controls**; once an item hits `0` remaining for a date, it automatically flips to **Sold Out** for that date without blocking other available items)
- [ ] **Special Peak-Day Per-Item Caps** (e.g., higher or lower batch counts for weekends or special occasions)
- [ ] **Blackout / Closed Dates** (any days the kitchen is closed — can be closed in one tap via **Mark Whole Date Full**)
- [ ] **Active Store Hours vs. After-Hours Framing** (e.g., active same-day hours `10:30 AM – 10:30 PM` remain on AirMenus; this link is explicitly positioned as the **After-Hours Pre-Order Link** for orders placed after store hours so daytime buyers are never confused and her paid AirMenus investment isn't cannibalized)
- [ ] **Minimum Lead Time / Cut-Off Hour** (default: earliest selectable date is **tomorrow**; confirm if next-day orders must be placed before a specific cut-off or if anytime after-hours/advance pre-orders are fine)
- [ ] **Exact Time Slots** (currently `11:00 AM – 1:00 PM`, `2:00 PM – 4:00 PM`, `4:00 PM – 6:00 PM`, `6:00 PM – 8:30 PM` — confirm or revise)
- [ ] **Whether Self Pick-Up Is Allowed** — if yes, confirm the exact pick-up area/landmark text to display (without exposing a private apartment number publicly before payment if preferred; e.g., *"Exact pick-up pin shared on WhatsApp after payment"*)

---

## 4. Payment, WhatsApp, Email & Delivery Policy Confirmation

Collect these values and enter them **only** in the git-ignored `contact.json` and private n8n/Render configs:

- [ ] **Display Owner / Brand Name** (`ownerName`, e.g., brand byline shown on site & email)
- [ ] **WhatsApp Greeting Name** (`greetingName`, used in `"Hi <name>!"` pre-filled WhatsApp message)
- [ ] **UPI Number (10 digits) & Verified UPI Payee Name** (`upiNumber`, `upiPayee`) — test a ₹1 transfer to confirm the exact bank payee name shown in GPay/PhonePe/Paytm
- [ ] **WhatsApp Business / Order Number** (`whatsappNumber`, digits only with country code `91...`) — test `https://wa.me/<number>` from mobile
- [ ] **Owner Gmail Address** — used to share the **`"La Crème Daily Orders"`** Google Sheet with `Editor` access
- [ ] **Sender Name & Reply-To Email** for customer confirmation emails (e.g., `La Crème Pre-Orders <sender@gmail.com>`)
- [ ] **Third-Party Courier Notice Wording** — confirm the Rapido / third-party courier disclaimer matches the bakery's real dispatch policy (charges paid directly to rider, tracking SMS sent on dispatch)
- [ ] **Optional Compliance / Allergen Footnote** — FSSAI registration number (if the owner wants it in the footer) and allergen notice (*"Baked in a kitchen that handles nuts, dairy, and gluten"*)

---

## 5. Why SMS / Phone OTP Verification Is Not Included

We evaluated adding phone OTP verification at ₹0 cost before the 14-day trial:

- **SMS OTP in India is not free:** Sending transactional SMS to Indian mobile numbers requires paid **TRAI DLT entity/header/template registration** plus per-SMS gateway charges (and Firebase's free Spark plan no longer includes free SMS OTP for India).
- **Email OTP adds unnecessary friction on Instagram mobile:** Customers arriving from an Instagram Story/bio inside Instagram's in-app browser frequently lose page state when switching to Gmail to copy a code, hurting conversion—and email OTP still does not verify their WhatsApp number.
- **Built-in zero-cost spam & order protection already in place:**
  1. **Direct UPI + WhatsApp screenshot confirmation** acts as a natural human verification gate—the kitchen only bakes orders whose payment status is flipped to `Paid` in the Google Sheet.
  2. **Lead API honeypot (`_hp`)** silently drops automated bot submissions.
  3. **Per-IP rate limiting** (`30 req/min` default) prevents form flooding.

If the bakery scales post-trial and wants automated SMS OTP or WhatsApp Business API confirmation, it can be added as a paid add-on once DLT/WhatsApp Cloud API billing is approved.

---

## 6. Owner Walkthrough & 14-Day Trial Alignment

Before sharing the public link in Instagram bio / Stories, align on:

- [ ] **3-Stage Scope Clarity (14-Day Free Trial → Paid After-Hours Pre-Order Service Alongside AirMenus → Unified Website After AirMenus Expires):** Confirm that the 14-day trial tests the **After-Hours Pre-Order Link** alongside `airmenus.in/lacreme`. After the 14-day trial succeeds, the paid plan keeps this **After-Hours Pre-Order service running reliably alongside AirMenus** until her AirMenus contract expires. Upgrading to a **complete unified website** (daytime same-day + after-hours pre-orders in one link) happens specifically after her AirMenus contract expires.
- [ ] **AirMenus Contract Expiry & Bio Link Split:** Note when her current AirMenus contract expires, and agree on labeling the Instagram bio/Stories clearly (*"Same-day orders (store hours) → AirMenus"* vs. *"After-Hours Pre-Orders (after 10:30 PM) → Pre-Order Link"*).
- [ ] **Trial Start & End Dates** (exact 14-day calendar window matching the n8n Cloud 14-day free trial)
- [ ] **Morning Baking Checklist Routine** — confirm the owner knows how to open the Google Sheet on mobile, verify incoming UPI screenshots on WhatsApp, and flip column `K` (`Payment Status`) from `Pending Screenshot` → `UPI Verified` → `Dispatched`
- [ ] **Kitchen Controls Access & Passcode** — agree on a private owner passcode (`ORCHBIZ_KITCHEN_PASSCODE` in Render) for `/lacreme/kitchen` (not linked on the public customer page; verified server-side and rate-limited against brute-force). Any menu, price, or per-item daily cap edits she saves there sync live across all customer phones via PostgreSQL, and real customer orders automatically decrement remaining stock.
- [ ] **Trial Success Criteria & Day-12 Check-In** — agree on what "success" looks like (e.g., after-hours orders captured, hours saved vs. manual WhatsApp DMs, ₹0 gateway fees saved) and schedule a 15-minute Day-12 review before the 14-day free n8n trial expires
- [ ] **Gate 2 Operator Approval** — verify all automated checks pass and operator approves production deployment (see [lacreme-14-day-free-trial-deployment.md](lacreme-14-day-free-trial-deployment.md))

---

## 7. Operator Technical Readiness Checklist (Before Going Live)

- [ ] `contact.json` populated locally (git-ignored) and `node tools\prepare-lacreme-demo.js --force` run cleanly
- [ ] Neon PostgreSQL project created (Singapore region) + JDBC URL ready
- [ ] n8n Cloud 14-day free trial created + `notify-business-owner.configured.workflow.json` imported & Active + Gmail App Password SMTP + Google Sheets OAuth connected
- [ ] Google Sheet with **two tabs** — `"La Crème Daily Orders"` (11 columns + `Payment Status` dropdown on `K2:K500`) and `"Custom Cake Enquiries"` (11 columns + `Status` dropdown on `K2:K500`) — created and shared with owner Gmail as `Editor`
- [ ] Render Free Web Service running `platform/lead-api` + `/actuator/health` returning `UP` + `lacreme` tenant registered + UptimeRobot 10-min keep-warm ping enabled
- [ ] Vercel Hobby deployment live over HTTPS with `vercel.json` proxy to Render and `/` → `/lacreme` redirect
- [ ] **End-to-End Smoke Test on a Real Phone:** submit 1 test order from a phone over mobile data, verify (1) branded confirmation email arrives in Inbox (not Spam), (2) Google Sheet row populates cleanly with all 11 columns, (3) WhatsApp pre-filled link opens correctly, and (4) test row is deleted before handing the URL to the owner

---

## 8. Ready-to-Send WhatsApp Message to Request Prerequisites From the Owner

Copy, customize the greeting, and send this directly to the owner:

> Hi! Before we launch your 14-day free La Crème **After-Hours Pre-Order Link** (which will run alongside your AirMenus link without disturbing daytime orders), could you please share these details so we can load everything cleanly?
>
> 1. **Menu Photos:** 1 clear photo per item (please send as WhatsApp *Document* or a Google Drive link, no text/watermarks on photos) + your logo file if you'd like it on the header.
> 2. **Final Menu & Prices:** Exact item names, short 1-line descriptions / tin weight, exact ₹ prices (and whether 5% GST applies on direct UPI orders), which items are eggless/veg, and which items should be live on Day 1.
> 3. **Per-Item Daily Limits & Store Timings:** Maximum quantity/tins your kitchen wants to accept **per item per day** (e.g., 6 Signature Tasting Boxes, 8 Brookies, 6 Matilda Cakes — plus any weekend/peak-day limits or closed dates), your active store hours (so we label the after-hours timing accurately), and your preferred delivery/pick-up time slots.
> 4. **Payment & Contact Details:** Exact UPI number + payee name, WhatsApp number for order screenshots, your Gmail ID (for the Morning Baking Checklist Google Sheet), and pick-up instructions (if self pick-up is allowed).
> 5. **Optional:** FSSAI number or any nut/dairy/allergen note you'd like in the footer.
>
> Once you share these, we'll set everything up, run a quick test order together, and send your live pre-order link!
