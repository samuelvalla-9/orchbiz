# OrchBiz Tools

Deterministic checks that back the agent pipeline ("AI proposes, code validates").

For step-by-step manual execution of all current test layers, including local
PostgreSQL/n8n and browser checks, see the [manual test runbook](../docs/manual-test-runbook.md).
Prefer running heavy suites in your own terminal rather than through an agent.

## Requirements
- Java 17+ and Maven 3.9+ on `PATH`. The first run of `tools\orchbiz.ps1` builds `tools/orchbiz-cli/target/orchbiz-cli.jar` and rebuilds it when sources change.

## Usage

```powershell
.\tools\orchbiz.ps1 --help
.\tools\orchbiz.ps1 <command> --help
```

Git Bash / POSIX: `tools/orchbiz <command>`. Commands run relative to the workspace root.

| Command | What it does | Used by |
|---|---|---|
| `init-client <slug> [--business-name N] [--package P]` | Creates `clients/<slug>/{intake,spec,deliverables/*,qa/evidence,handover}` and `state.json` from the template. Refuses to overwrite. | Operator, Orchestrator |
| `parse-intake <slug> [file] [--dry-run]` | Reads `.csv`/`.xlsx`, splits list fields, converts consent to boolean, derives budget amount/currency, validates against `intake/intake.schema.json`, writes `intake/intake.validated.json` only if valid. | Business Analyst |
| `check-scope <slug>` | Classifies requested modules as included / add-on / out-of-scope for the package and checks manifests exist. | Business Analyst, Architect |
| `check-budget <slug> [--json]` | Sums package base cost + module `estimatedMonthlyCostUSD`, converts the client budget using `catalogue/fx-rates.json`, fails if over budget. `--json` output goes into `architecture-plan.json` `costEstimate`. | Architect |
| `check-gate <slug> gate1\|gate2` | Fails unless the gate is approved with `approvedBy` and `approvedAt` recorded (Gate 2 also re-checks Gate 1). | Stage 3 and Stage 5 agents |
| `validate <schema> <file...>` | Validates JSON against a named schema (`intake`, `manifest`, `package`, `state`, `architecture-plan`, `website-copy`, `site-config`, `workflows-config`, `qa-report`) or a schema path. | All agents |
| `validate-client <slug> [--require a,b]` | Validates every known artifact in the client folder and checks they all belong to that client (tenant isolation). | Orchestrator, QA |
| `validate-catalogue` | Validates every module manifest and package: ids vs folders, dependencies, intake module enums, `implementation` paths, and n8n blueprint structure (inactive, credentials by `*_REF` name only). | Architect, CI |
| `scan-secrets <path...> \| --staged` | Regex scan for keys, tokens, private keys and assigned passwords. Placeholders such as `${VAR}` and `*_REF` names are allowed; a line containing `orchbiz:allow-secret` is ignored. | Workflow Engineer, QA, pre-commit hook |
| `scaffold-site <slug> [--preset P] [--delivery-mode M] [--form-endpoint U] [--phone P] [--whatsapp W] [--maps-url U] [--force]` | Deterministically generates schema-valid `deliverables/website/site.config.json` (with optional static-webhook/mailto delivery and quick contact actions) and a compact `deliverables/content/copy-brief.json` from `intake.validated.json` (0 LLM tokens). | Operator, Fast-Track Website |
| `export-site <slug> --out <dir> [--force]` | Validates `site.config.json` and `website-copy.json` (schema, tenant isolation, secret scan) and exports a standalone, tweakable Angular project to `<dir>` with demo showcase assets stripped. | Operator, Fast-Track Website |

Exit codes: `0` passed, `1` check failed / blocked, `2` usage or environment error.

## Smoke and workflow tests

```powershell
$env:ORCHBIZ_ADMIN_TOKEN = '<value from your local .env>'
.\tools\smoke\lead-api-smoke.ps1 -BaseUrl http://localhost:8080 [-SkipNotification]
node tools/workflow-tests/code-nodes.test.js
```

`lead-api-smoke.ps1` runs against a running lead API (local, Docker Compose or staging, never production). It checks health, admin auth, CSL-01..04, the honeypot, the classification/draft write-back endpoints and, unless `-SkipNotification` is set, that the `lead.created` event reaches the webhook (`notificationStatus` = `SENT`). It uses the `smoke-test-tenant` tenant. Exit codes follow the CLI: `0`, `1`, `2`. Save its output in `clients/<slug>/qa/evidence/` when you use it as QA evidence.

`code-nodes.test.js` uses only Node built-ins (no npm). It runs the JavaScript inside the n8n Code nodes of `classify-enquiry`, `draft-follow-up`, and `notify-business-owner` with mocked n8n globals and checks CLE-01/02/03, DFU-01/02/03, generic `dry-run` gating, and the `lacreme` live branded HTML email + 11-column Google Sheets payload.

For the La Crème pitch, `node tools\prepare-lacreme-demo.js` generates an ignored n8n workflow
from the ignored contact file used by the website. It retains live mode and never activates the
workflow or sends messages. See the [setup and demo guide](../docs/lacreme-setup-and-demo-guide.md) for the
one-time setup and re-import instructions.

## Local Docker Compose helper (`local-stack.bat` / `local-stack.ps1`)

For Docker-capable Windows workstations, `tools\local-stack.bat` wraps `tools\local-stack.ps1` to automate local stack setup and verification without manually editing `.env` or pasting tokens:

```powershell
.\tools\local-stack.bat                      # interactive numbered menu
.\tools\local-stack.bat init                 # configure hooks + create git-ignored .env with random secrets
.\tools\local-stack.bat up                   # build/start Compose stack and wait for /actuator/health
.\tools\local-stack.bat smoke                # run lead-api-smoke.ps1 using ORCHBIZ_ADMIN_TOKEN from .env
.\tools\local-stack.bat enable-classify      # add classify-enquiry webhook to .env and recreate lead-api
.\tools\local-stack.bat disable-classify     # revert .env to lead-events webhook only and recreate lead-api
.\tools\local-stack.bat verify-persistence   # restart stack, check persisted leads, and test pg_dump
.\tools\local-stack.bat register-demo-tenant    # upsert example-learning-studio for browser-to-Compose checks
.\tools\local-stack.bat register-lacreme-tenant # upsert lacreme (UTF-8 payload, dedupeWindowHours=0) for /lacreme demo
.\tools\local-stack.bat inspect                 # show latest smoke/demo/lacreme leads and stored follow-up drafts
.\tools\local-stack.bat test-java            # auto-select JDK 17+, run lead-api tests, workflow tests + scan-secrets
.\tools\local-stack.bat status               # print tool versions, Compose status, health, and webhook targets
.\tools\local-stack.bat stop                 # stop containers while preserving PostgreSQL and n8n volumes
```

## Pre-commit hook

```powershell
git config core.hooksPath tools/hooks
```

`tools/hooks/pre-commit` blocks staged files under `clients/` (except `clients/README.md` and `clients/_template/`) and runs `scan-secrets --staged`.

## Development

```powershell
mvn -f tools/orchbiz-cli/pom.xml package     # compile + run tests + build the jar
```

Tests in `tools/orchbiz-cli/src/test` copy the real `intake/`, `catalogue/`, `schemas/`, `clients/_template/` and `platform/` (without `target/`) into a temp folder and exercise every command against the sample intake.

CI (`.github/workflows/ci.yml`) builds and tests this CLI and `platform/lead-api`, then runs `validate-catalogue`, the n8n Code-node tests and `scan-secrets .` on every push and pull request.
