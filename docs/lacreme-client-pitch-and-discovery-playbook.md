# La Crème — Client Discovery, AirMenus Contrast & Unified Website Pitch Playbook

Use this playbook during your discovery call and live demo with the La Crème owner. It helps you confirm how their current `airmenus.in/lacreme` + Razorpay setup operates first, then smoothly positions your **single branded website** (daytime ordering + 24/7 pre-orders + per-item kitchen caps + zero middleman fees) as a clear upgrade.

> **Tactical Note — Confirm the ₹850 → ₹892.50 (+5%) Question First:**
> On `airmenus.in/lacreme`, an ₹850 item (e.g., *The Brookie*) checks out at **₹892.50 / ₹893** (`+₹42.50`, exactly **5%**, labeled *"Incl. taxes & charges"*), while Razorpay typically deducts ~2% + GST from the **merchant's** payout. Always ask Question 4 below before making pricing claims:
> - **Case A — WhatsApp/UPI orders are ₹850 flat:** Highlight **both customer savings and merchant savings** (*"Customers save ₹42.50 per tin and you receive the full ₹850 instantly via UPI"*).
> - **Case B — The bakery is GST-registered and collects 5% GST everywhere:** Acknowledge it cleanly (*"No problem—we can display exact 5% GST transparently on the bill too, and you STILL eliminate AirMenus' platform fee + Razorpay's ~2% payout cut while getting instant bank settlement instead of waiting T+2 days"*).

---

## Phase 1 — Discovery Questions (Ask Before Showing the Demo · ~5 Minutes)

Keep the tone consultative and curious (*"Before I show you what I built, I want to understand how your current setup works so I don't suggest anything irrelevant"*):

### A. Current AirMenus Workflow & Cost
1. **How does an order flow right now from `airmenus.in/lacreme` to your kitchen?** When an order lands, do you manually copy items into WhatsApp, a notebook, or Excel to plan the next morning's baking?
2. **What is AirMenus charging you right now?** Is it a monthly subscription, a per-order commission, or both—on top of Razorpay's gateway deduction?
3. **How fast do Razorpay settlements hit your bank account?** *(Usually T+2 working days vs. instant settlement with direct UPI.)*

### B. The ₹850 vs. ₹892.50 & WhatsApp Pipeline Question
4. **On `airmenus.in/lacreme`, an ₹850 item becomes ₹892.50 at checkout ("Incl. taxes & charges"). When a customer messages you directly on WhatsApp and pays via PhonePe/GPay, do you charge ₹850 or ₹892.50?**
5. **Roughly what share of your orders come through AirMenus vs. Instagram/WhatsApp DMs?** *(Most artisan bakeries still handle a large share—especially festive and custom pre-orders—manually in DMs.)*

### C. Operational Ceilings (Sets Up Your Live Demo)
6. **What happens after 10:30 PM or when your store is offline on AirMenus?** When someone watches your reel at midnight and clicks your bio link, can they reserve a bake for tomorrow or Christmas, or do they leave?
7. **During busy periods like Christmas, how do you cap how many units of a specific item the kitchen can bake** (e.g., max 6 Matilda Cakes or 8 Brookies in a day)—do you have to manually monitor orders and toggle items out of stock mid-day?
8. **Can you easily export your AirMenus customer list** (names, emails, WhatsApp numbers, order history) to announce festive drops yourself?
9. **Are you happy sharing `airmenus.in/lacreme` as your brand link, or would you prefer your own clean branded La Crème website link?**

---

## Phase 2 — Pitch Script (AirMenus Contrast → Single Unified Website)

> **Positioning Rule:** Never criticize the owner's past choice of AirMenus. Frame it respectfully: **"AirMenus was a great starter tool—La Crème has simply outgrown a rented menu link."**

### 1. The Reframe (Exposing AirMenus' Ceiling Respectfully)
> *"AirMenus did its job to get an online menu up quickly—but right now, you're renting a page inside someone else's URL (`airmenus.in/lacreme`), giving away platform + Razorpay cuts on every order, losing late-night Instagram traffic whenever the store closes, and still piecing together your morning baking list manually."*

### 2. The Core Offer — One Single Branded Website for Everything
> *"What I'm offering is **your own dedicated La Crème website**—your dark-green and gold branding, your own link, zero third-party platform branding—where **one single website** replaces the patchwork:*
>
> 1. **Active Daytime Ordering + 24/7 Pre-Orders in One Link:** During your active hours, it runs smoothly for same-day orders just like your current flow. After hours (10:30 PM+) and during festive drops like Christmas, the exact same link seamlessly captures **24/7 next-day and festive pre-orders** instead of turning buyers away.
> 2. **Built for a Small-Batch Kitchen (Per-Item Daily Caps):** You get **Owner Kitchen Controls** where you set a custom daily batch limit **for each item** (e.g., 6 Christmas Boxes, 8 Brookies, 6 Matilda Cakes), override caps for busy dates, and choose which items even appear on the pre-order menu that day. The moment Brookies hit 0 left, only Brookies flip to **Sold Out** automatically—your kitchen never gets overbooked.
> 3. **Zero Middleman Cuts & Instant Money:**
>    - *[If WhatsApp orders are ₹850 flat:]* Customers pay exact menu prices via direct UPI (saving ₹42.50 per tin compared to AirMenus) and funds hit your bank **instantly**, not T+2 days later.
>    - *[If 5% GST applies everywhere:]* We show the exact 5% GST transparently, and you still cut out AirMenus' fees + Razorpay's ~2% gateway deduction with instant UPI settlement.
> 4. **Automated Morning Ops (Zero DM Chaos):** Every order automatically emails the customer a branded La Crème confirmation, opens a pre-filled WhatsApp payment-screenshot message (Order ID + items + exact total + Google Maps pin), and logs a clean 10-column row into your **Morning Baking Checklist Google Sheet**.
> 5. **100% Customer Data Ownership:** Every buyer's name, email, and WhatsApp number stays in your own sheet/database—so you can broadcast Christmas, Valentine's Day, or new launches directly to past customers for free."*

---

## Phase 3 — Live 3-Minute Demo Sequence

Run the local demo from [lacreme-setup-and-demo-guide.md](lacreme-setup-and-demo-guide.md) at **`http://localhost:4200/lacreme`** in Chrome mobile view (`390 × 844`):

1. **First Impression (20 sec):** Show the dark-green & gold La Crème branding, **Live Daily Stock** banner (`24 bakes left across 5 items for tomorrow`), and live per-item remaining badges (`3 of 6 left`, `6 of 8 left`).
2. **Fast Customer Checkout (45 sec):** Add *Christmas Special Box* + *The Brookie* → show **Cart Items + Order Instructions** → tap **Saved Delivery Addresses** (Home/Work + Maps pin) → expand **Total Bill** (₹0 platform/gateway fees) → point out the exact **3-point third-party courier disclaimer** above submit → tap **Reserve Baking Slot**.
3. **Automated Back-Office Reveal (45 sec):**
   - Show the **Confirmation Card** (Order ID + 1-tap Copy UPI + pre-filled WhatsApp CTA) and point out that per-item stock decremented automatically (`3 → 2 left`, `6 → 5 left`).
   - Show the **branded HTML confirmation email** in Gmail.
   - Show the new row in **`La Crème Daily Orders`** Google Sheet with the `Pending Screenshot → UPI Verified → Dispatched` dropdown.
4. **The Closer — Owner Kitchen Controls (45 sec):**
   - Tap **Owner Kitchen Controls** (or open `http://localhost:4200/lacreme/kitchen`).
   - Raise *The Brookie* default cap `+1`, tap **Cap Full** on *Matilda Cake* for tomorrow, and tap **Hide from Menu** on an item not being baked that day → tap **← View Customer Page** to show it update live in 1 second.
   - Remind her: *"You control what's on the menu and exact per-item batch limits yourself in seconds—no developer needed."*

---

## Phase 4 — Objection Handlers & Smooth Close

| Objection | Calm, Consultative Response |
|---|---|
| **"AirMenus already works fine for us."** | *"Keep AirMenus running during daytime with zero disruption. Let's run this as a **14-day free trial** in your Instagram Story/bio for Christmas and after-hours pre-orders. On Day 12 we'll review real numbers—orders captured after 10:30 PM, fees saved, and hours saved. If it wins, we combine daytime + pre-orders into one branded website and you can cancel AirMenus completely."* |
| **"Customers might prefer Razorpay checkout instead of UPI screenshots."** | *"Direct UPI saves ~2–2.5% per order with instant settlement and zero failed-gateway dropouts—most Instagram bakeries already verify UPI screenshots on WhatsApp, we just automate the Order ID, email, and baking sheet around it. And if you ever want Razorpay UPI embedded directly later, we can plug your own Razorpay account in—still without paying AirMenus."* |
| **"We're too busy with Christmas orders to set up something new."** | *"You don't build or configure anything. Just send your item photos, final menu/prices, per-item daily caps, and UPI/Gmail on WhatsApp (takes 5 minutes). We'll configure everything, smoke-test it on mobile, and hand you a ready link within 24 hours."* |
| **"How much will this cost?"** | *"Zero cost for the 14-day trial so the system proves itself with real orders first. On Day 12, once you see the ROI against AirMenus + Razorpay, we'll share a competitive setup + monthly plan tailored to your volume."* *(Insert your own competitive pricing here.)* |

---

## Immediate Next Step After a "Yes"

Send the ready-to-copy WhatsApp checklist from Section 8 of **[lacreme-14-day-trial-prerequisites.md](lacreme-14-day-trial-prerequisites.md)** right after the call so the owner shares her menu photos, final prices, per-item daily caps, and UPI/Gmail details the same day.

---

## Related Guides

- **Local setup, verification & live demo script:** [lacreme-setup-and-demo-guide.md](lacreme-setup-and-demo-guide.md)
- **14-day trial pre-deployment prerequisites:** [lacreme-14-day-trial-prerequisites.md](lacreme-14-day-trial-prerequisites.md)
- **14-day free production trial deployment guide:** [lacreme-14-day-free-trial-deployment.md](lacreme-14-day-free-trial-deployment.md)
