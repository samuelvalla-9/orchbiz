# OrchBiz

[![CI status for main](https://github.com/samuelvalla-9/orchbiz/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/samuelvalla-9/orchbiz/actions/workflows/ci.yml?query=branch%3Amain) [![Live Showcase](https://img.shields.io/badge/Live_Showcase-GitHub_Pages-263B63)](https://samuelvalla-9.github.io/orchbiz/)

**Live interactive demo:** [**Explore all 3 fictional businesses rendered from JSON →**](https://samuelvalla-9.github.io/orchbiz/)

Building an enquiry site for another business should mean changing its services, copy and form fields, not asking an LLM to write the same application again. **OrchBiz is a config-driven, multi-agent delivery platform:** agents produce schema-validated JSON for reusable website templates and automation blueprints. The goal is to spend fewer LLM tokens on bespoke code. Token savings have not been benchmarked.

**Status:** operator-led and in development, not a production-ready SaaS. The public website below is live and runnable; the [operating model and MVP scope](docs/system-operating-model-and-mvp.md) distinguish it from the proposed client pilot.

## One template, three fictional businesses

![Example Learning Studio desktop landing page with a headline, an enquiry button and a link to sample services](docs/media/example-learning-studio-desktop.png)

The [Angular template](catalogue/websites/business-landing-page/template/src/app/app.html) renders entirely from JSON configuration and copy files. Changing `theme.layoutPreset`, palette tokens, `enabledModules`, and `enquiryForm.fields` changes the visual style, sections, and form inputs without generating another component:

| Fictional demo (Live) | Preset | Configured differences | Files |
|---|---|---|---|
| [**Example Learning Studio**](https://samuelvalla-9.github.io/orchbiz/?demo=example-learning-studio) | `editorial` | Serif editorial hero, course-interest select, manual follow-up booking | [`site.config.json`](catalogue/websites/business-landing-page/template/public/assets/site.config.json) · [`website-copy.json`](catalogue/websites/business-landing-page/template/public/assets/website-copy.json) |
| [**Harborview Dental Studio**](https://samuelvalla-9.github.io/orchbiz/?demo=harborview-dental-demo) | `modern-clean` | Sticky header, pill buttons, booking callout, Call & Directions mobile bar | [`site.config.json`](catalogue/websites/business-landing-page/template/public/assets/demos/harborview-dental-demo/site.config.json) · [`website-copy.json`](catalogue/websites/business-landing-page/template/public/assets/demos/harborview-dental-demo/website-copy.json) |
| [**Kiln & Crumb Bakery**](https://samuelvalla-9.github.io/orchbiz/?demo=kiln-and-crumb-demo) | `bold-local` | Top accent stripe, offset cards, Call & WhatsApp bar, zero-backend `mailto-fallback` form | [`site.config.json`](catalogue/websites/business-landing-page/template/public/assets/demos/kiln-and-crumb-demo/site.config.json) · [`website-copy.json`](catalogue/websites/business-landing-page/template/public/assets/demos/kiln-and-crumb-demo/website-copy.json) |

<img src="docs/media/example-learning-studio-mobile.png" width="300" alt="Mobile enquiry form showing the configured name, contact and course-interest fields for Example Learning Studio">

Published from `main` via the [GitHub Pages workflow](.github/workflows/pages.yml) at **<https://samuelvalla-9.github.io/orchbiz/>**.

## Try in 60 seconds

**Prerequisites:** a clone of this repository, Node.js 24 LTS and npm 11. From the repository root:

```sh
cd catalogue/websites/business-landing-page/template
npm ci
npm start
```

Open **<http://localhost:4200>** and use the top showcase bar (or `?demo=harborview-dental-demo` / `?demo=kiln-and-crumb-demo`) to switch between all three fictional businesses. Browsing needs no credentials, API, n8n or LLM; **submitting** needs a running lead API configured for the selected demo tenant. The first dependency install may take longer. Stop the preview with `Ctrl+C`.

## Tech stack & engineering highlights

| Mechanism | What it does | Evidence |
|---|---|---|
| Transactional outbox · Spring Boot / PostgreSQL | Writes each new lead and its pending event in one transaction. A separate dispatcher delivers events to n8n, outside the form request. | [Lead write](platform/lead-api/src/main/java/com/orchbiz/leadapi/lead/LeadService.java) · [Dispatcher](platform/lead-api/src/main/java/com/orchbiz/leadapi/events/EventDispatcher.java) |
| JSON Schema gates · Java CLI | Checks generated artifacts against contracts. CI validates both the fictional site configuration and its copy. | [Site schema](schemas/site-config.schema.json) · [Copy schema](schemas/website-copy.schema.json) · [CI workflow](.github/workflows/ci.yml) |
| Accessibility regressions · Angular / Playwright / axe | Checks the rendered fixture against automated WCAG 2.1 A/AA rules. Browser tests also cover mobile overflow and form behavior with a mocked API. These checks are not a conformance certification. | [Browser suite](catalogue/websites/business-landing-page/template/e2e/site.spec.ts) |
| Secret scanner · Git hook / CI | Scans staged changes before commit when the hook is installed; CI scans the repository. | [Pre-commit hook](tools/hooks/pre-commit) · [Scanner](tools/orchbiz-cli/src/main/java/com/orchbiz/cli/SecretScanner.java) |

## How delivery works

The [CLI](tools/README.md) validates a CSV or Excel brief. [Specialist agents](agents/README.md) select [versioned catalogue modules](catalogue/README.md); the operator approves scope and budget before assembly, then reviews QA evidence before release. These are human decisions, not agent sign-offs.

For a **fast-track, low-token website prototype** you can tweak and upgrade to production later:

```powershell
.\tools\orchbiz.ps1 init-client <slug>
.\tools\orchbiz.ps1 parse-intake <slug>            # validates CSV/XLSX -> intake.validated.json
.\tools\orchbiz.ps1 scaffold-site <slug>           # 0 LLM tokens -> site.config.json + compact copy-brief.json
# Run .github/prompts/00-fast-track-website.prompt.md to produce website-copy.json in one focused turn
.\tools\orchbiz.ps1 export-site <slug> --out ..\exports\<slug>-website
```

`export-site` validates both JSON files, scans them for secrets, strips the fictional demo switcher, and writes a standalone Angular 21 project ready for `npm ci && npm start` or static deployment.

- [Fast-track single-shot website prompt](.github/prompts/00-fast-track-website.prompt.md)
- [Agent handoffs and approval gates](docs/agent-workflow.md)
- [Setup, trial run and capability matrix](docs/orchbiz-setup-and-trial-run-guide.md)
- [Manual test runbook](docs/manual-test-runbook.md)
- [La Crème after-hours pre-order setup & demo guide](docs/lacreme-setup-and-demo-guide.md) · [Outreach email template](docs/lacreme-outreach-email-template.md) · [Client pitch & discovery playbook](docs/lacreme-client-pitch-and-discovery-playbook.md) · [14-day trial prerequisites](docs/lacreme-14-day-trial-prerequisites.md) · [14-day free production trial guide](docs/lacreme-14-day-free-trial-deployment.md)
