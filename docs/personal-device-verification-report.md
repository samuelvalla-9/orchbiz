# Personal-Device Verification Report (`MVP_Build`)

### Personal-Device Verification Report (MVP_Build)

- **Branch & Commit tested:** `MVP_Build` @ `7c40cab` (plus local `EventDispatcher.java` HTTP/1.1 fix prepared for commit)
- **Versions:**
  - Docker / Compose: Docker Engine `29.10.1` (Docker Desktop `4.101.0`) / Docker Compose `v5.8.1`
  - Java / Maven: Host default `mvn -v`: Apache Maven `3.9.15`, Java `1.8.0_461` (`D:\JAVA\jre`); host JDK `21.0.11` (`C:\Program Files\Java\jdk-21.0.11`) used for `mvn test`; container runtime uses `eclipse-temurin:17-jre` (`Java 17.0.21.1`)
  - Node / npm: Node `v24.14.1` / npm `11.13.0`
  - Exact n8n container version: `3.4.4`
- **Results:**
  - Step 3 (`docker compose up` + `/actuator/health`): PASS
  - Step 4 (`lead-api-smoke.ps1` with `NBO-01` + n8n dry-run execution): PASS (after `EventDispatcher.java` fix; all 11 smoke checks passed and n8n Executions recorded 2 green `Success` runs, IDs `2` and `3`)
  - Step 5 (Restart persistence + optional `pg_dump`): PASS (`docker compose restart` -> `/actuator/health` `UP`, lead `c9ae027b-18ad-4eb6-be3a-6fb5b4d349bd` persisted with `notificationStatus: SENT` and `classificationStatus: pending`; `pg_dump` wrote `36610` bytes cleanly)
  - Step 6 (`classify-enquiry` no-AI execution + `draft-follow-up` import): SKIPPED (not yet run)
  - Step 7 (Optional live browser-to-Compose submission): SKIPPED (not yet run)
- **Pushed to `origin/MVP_Build`?** No (ready to commit and push)
- **Issues / Warnings / Notes (secrets redacted):**
  - **Fix in `platform/lead-api/src/main/java/com/orchbiz/leadapi/events/EventDispatcher.java`:** Java 17's `HttpClient.newBuilder()` defaulted to `HTTP_2`, sending cleartext `Upgrade: h2c` / `Connection: Upgrade, HTTP2-Settings` headers to `http://n8n:5678/webhook/orchbiz/lead-events`. `n8n` `3.4.4` rejected `h2c` upgrade requests with a bare `HTTP/1.1 404 Not Found` and closed the connection, causing `HTTP 404` and `IOException: http1_0 content, bytes received: 0` on retries. Setting `.version(HttpClient.Version.HTTP_1_1)` resolved the failure; `mvn -B -f platform\lead-api\pom.xml test` passed (`Tests run: 28, Failures: 0, Errors: 0, Skipped: 0`).
  - **n8n credentials & startup indexing:** Active workflow `OrchBiz - notify-business-owner (lead.created)` is bound to `Header Auth account` (`httpHeaderAuth`) and `SMTP account` (`smtp`). Even while webhook delivery and executions `2` and `3` succeeded, n8n startup logs reported `Processed 0 draft workflows, 0 published workflows, 0 unpublished workflows.`
  - **n8n container warnings:** `n8n` `3.4.4` logged compatibility/deprecation notices for PostgreSQL 16 (recommends 17+), `WEBHOOK_URL` (recommends `N8N_WEBHOOK_URL`), deprecated internal `N8N_RUNNERS_MODE`, and missing Python 3 for internal Python task runners.
  - **Host Java baseline:** Default `JAVA_HOME` / `PATH` resolves to Java `1.8.0_461`, which cannot run `tools/orchbiz.ps1` or `tools/hooks/pre-commit` (`<maven.compiler.release>17</maven.compiler.release>`). Pointing `JAVA_HOME` and `PATH` to `C:\Program Files\Java\jdk-21.0.11` resolves this on this device.
  - **Image tag:** `docker-compose.yml` still uses `n8nio/n8n:latest`; tested container version is `3.4.4`.
