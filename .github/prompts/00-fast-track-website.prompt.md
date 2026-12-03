---
description: Low-token single-shot prompt to generate website-copy.json from a scaffolded copy-brief.json and export a standalone Angular website.
---

Generate `website-copy.json` for an OrchBiz client engagement using the minimum context required.

## Token-Discipline Rules
- **Read ONLY these two files first:**
  1. `clients/<client-slug>/deliverables/content/copy-brief.json`
  2. `schemas/website-copy.schema.json`
- **Do NOT** read `platform/`, `catalogue/`, `docs/`, `agents/prompts/`, or Angular template source files. All template structure, modules, theme tokens, and form fields were already generated deterministically into `site.config.json` by `orchbiz scaffold-site`.

## Steps
1. Ask for `<client-slug>` if it was not provided. If `clients/<client-slug>/deliverables/content/copy-brief.json` does not exist, instruct the operator to run:
   ```powershell
   .\tools\orchbiz.ps1 scaffold-site <client-slug>
   ```
   and stop.
2. Author `clients/<client-slug>/deliverables/content/website-copy.json` strictly matching `schemas/website-copy.schema.json` using ONLY facts present in `copy-brief.json`:
   - `clientSlug` must match `<client-slug>`.
   - `hero`: clear headline (3-120 chars), subheadline (<=300 chars), `primaryCta` from `copy-brief.json`, and optional `secondaryCta`.
   - `services`: derive each service card from `coreOfferings` without inventing prices, durations, or guarantees not stated in `copy-brief.json`.
   - `differentiators`: derive from `keyDifferentiators`; mark `"source": "intake"` for direct brief items and `"source": "needs-client-verification"` for rephrased claims.
   - `testimonials`: include ONLY quotes explicitly present in `verifiedTestimonials` (with `"source": "intake-verified-testimonials"`). If `verifiedTestimonials` is empty, emit `[]`. Never invent testimonials.
   - `faq`: derive from `topFaqs` (`"source": "intake"`). Add at most 2 concise suggested FAQs (`"source": "suggested-needs-client-approval"`) if helpful, without fabricating policies.
   - `about`, `enquiryCta`, `footer`, and `seo` (`title` <=70 chars, `description` <=170 chars) grounded strictly in `copy-brief.json`.
3. Validate immediately with the OrchBiz CLI:
   ```powershell
   .\tools\orchbiz.ps1 validate website-copy clients/<client-slug>/deliverables/content/website-copy.json
   ```
   Fix any schema failure and re-run until it exits `0`.
4. Print the exact next command for the operator to export a standalone, tweakable Angular website:
   ```powershell
   .\tools\orchbiz.ps1 export-site <client-slug> --out ..\exports\<client-slug>-website
   ```
5. Do **not** commit client engagement files under `clients/<client-slug>/`, do not approve Gate 1 or Gate 2, and do not invent claims or credentials.
