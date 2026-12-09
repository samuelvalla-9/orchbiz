<#
.SYNOPSIS
  Helper script for setting up, running, and verifying the OrchBiz local Docker Compose stack.

.DESCRIPTION
  Automates repetitive local stack operations on Windows (PowerShell 5.1+):
    - init                 Configure repo-local pre-commit hook and generate a git-ignored .env
                           from .env.example with random 40-char secrets (never overwrites .env).
    - up                   Ensure .env is ready, validate docker-compose.yml, start/build the stack,
                           wait for /actuator/health=UP, and print service + n8n versions.
    - smoke                Read ORCHBIZ_ADMIN_TOKEN from .env (in-memory only) and run
                           tools/smoke/lead-api-smoke.ps1.
    - enable-classify      Enable both lead-events and classify-enquiry webhook targets in .env
                           and recreate only lead-api.
    - disable-classify     Revert LEAD_EVENTS_WEBHOOK_URL in .env to lead-events only and
                           recreate lead-api.
    - verify-persistence   Restart the Compose stack, confirm persisted smoke-test leads via the
                           Admin API, and run a temporary pg_dump backup check.
    - register-demo-tenant Register the fictional example-learning-studio tenant in lead-api for
                           live browser-to-Compose testing.
    - register-lacreme-tenant Register the La Crème pre-order tenant (lacreme)
                           in lead-api with dedupeWindowHours=0 for live demo submissions.
    - inspect              Show the latest leads and stored follow-up drafts for smoke-test-tenant
                           (or example-learning-studio) via the Admin API.
    - test-java            Auto-detect Java 17+ for this session, run lead-api unit tests, workflow
                           code-node tests (if Node is installed), and secret scanning.
    - status               Print tool versions, Compose status, API health, and non-secret .env state.
    - stop                 Stop Compose containers while preserving PostgreSQL and n8n volumes.
    - menu                 Interactive numbered menu (default when run without arguments).

.EXAMPLE
  .\tools\local-stack.bat up
  .\tools\local-stack.bat smoke
  .\tools\local-stack.bat enable-classify
#>
[CmdletBinding()]
param(
    [ValidateSet(
        'menu', 'init', 'up', 'smoke',
        'enable-classify', 'disable-classify',
        'verify-persistence', 'register-demo-tenant', 'register-lacreme-tenant',
        'inspect', 'test-java', 'status', 'stop'
    )]
    [string]$Action = 'menu',
    [switch]$SkipNotification,
    [string]$BaseUrl = 'http://localhost:8080',
    [string]$JavaHome = ''
)

$ErrorActionPreference = 'Stop'

$script:RepoRoot = Split-Path -Parent $PSScriptRoot
$script:EnvFile = Join-Path $script:RepoRoot '.env'
$script:EnvExampleFile = Join-Path $script:RepoRoot '.env.example'
$script:SmokeScript = Join-Path $PSScriptRoot 'smoke\lead-api-smoke.ps1'
$script:SingleWebhookUrl = 'http://n8n:5678/webhook/orchbiz/lead-events'
$script:DualWebhookUrl = 'http://n8n:5678/webhook/orchbiz/lead-events,http://n8n:5678/webhook/orchbiz/classify-enquiry'
$script:RequiredSecretKeys = @(
    'POSTGRES_PASSWORD',
    'N8N_ENCRYPTION_KEY',
    'ORCHBIZ_ADMIN_TOKEN',
    'LEAD_EVENTS_WEBHOOK_TOKEN'
)

function Write-Section {
    param([string]$Title)
    Write-Host ''
    Write-Host ("=== {0} ===" -f $Title) -ForegroundColor Cyan
}

function Write-Utf8NoBom {
    param([string]$Path, [string]$Text)
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Text, $encoding)
}

function New-RandomToken {
    param([int]$Length = 40)
    $alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
    $maxValid = 248 # 62 * 4, avoids modulo bias
    $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
    $buffer = New-Object byte[] 64
    $chars = New-Object System.Text.StringBuilder $Length
    try {
        while ($chars.Length -lt $Length) {
            $rng.GetBytes($buffer)
            foreach ($b in $buffer) {
                if ($b -lt $maxValid) {
                    [void]$chars.Append($alphabet[$b % $alphabet.Length])
                    if ($chars.Length -ge $Length) { break }
                }
            }
        }
    } finally {
        $rng.Dispose()
    }
    return $chars.ToString()
}

function Invoke-NativeCapture {
    param([string]$FilePath, [string[]]$Arguments)
    if (-not (Test-Path $FilePath) -and -not (Get-Command $FilePath -ErrorAction SilentlyContinue)) {
        return [pscustomobject]@{ ExitCode = 127; Output = '' }
    }
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $FilePath @Arguments 2>&1 | Out-String
        $code = $LASTEXITCODE
    } catch {
        $output = $_.Exception.Message
        $code = 1
    } finally {
        $ErrorActionPreference = $prev
    }
    [pscustomobject]@{ ExitCode = $code; Output = $output.Trim() }
}

function Read-EnvMap {
    param([string]$Path)
    $map = @{}
    if (-not (Test-Path $Path)) { return $map }
    foreach ($line in [System.IO.File]::ReadAllLines($Path)) {
        $trimmed = $line.Trim()
        if ([string]::IsNullOrWhiteSpace($trimmed) -or $trimmed.StartsWith('#')) { continue }
        $idx = $trimmed.IndexOf('=')
        if ($idx -lt 1) { continue }
        $key = $trimmed.Substring(0, $idx).Trim()
        $val = $trimmed.Substring($idx + 1).Trim()
        if ($val.Length -ge 2) {
            if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
                $val = $val.Substring(1, $val.Length - 2)
            }
        }
        $map[$key] = $val
    }
    return $map
}

function Get-MissingOrPlaceholderSecrets {
    param([hashtable]$EnvMap)
    $bad = @()
    foreach ($key in $script:RequiredSecretKeys) {
        if (-not $EnvMap.ContainsKey($key)) {
            $bad += $key
            continue
        }
        $val = $EnvMap[$key]
        if ([string]::IsNullOrWhiteSpace($val) -or $val -match '^change-me') {
            $bad += $key
        }
    }
    return $bad
}

function Assert-EnvReady {
    if (-not (Test-Path $script:EnvFile)) {
        throw "Local .env file not found. Run 'tools\local-stack.bat init' (or 'up') first."
    }
    $map = Read-EnvMap $script:EnvFile
    $bad = Get-MissingOrPlaceholderSecrets $map
    if ($bad.Count -gt 0) {
        throw ("Local .env still has missing or placeholder values for: {0}. Update .env before continuing." -f ($bad -join ', '))
    }
    return $map
}

function Assert-DockerRunning {
    $ver = Invoke-NativeCapture 'docker' @('info', '--format', '{{.ServerVersion}}')
    if ($ver.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($ver.Output)) {
        throw "Docker Engine is not reachable. Start Docker Desktop (Linux containers) and try again."
    }
}

function Wait-ApiHealth {
    param([int]$TimeoutSeconds = 60)
    $healthUrl = ($BaseUrl.TrimEnd('/')) + '/actuator/health'
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    Write-Host ("Waiting for {0} ..." -f $healthUrl) -ForegroundColor DarkGray
    while ((Get-Date) -lt $deadline) {
        try {
            $res = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 5 -ErrorAction Stop
            if ($res.status -eq 'UP') {
                Write-Host "API health: UP" -ForegroundColor Green
                return $true
            }
        } catch {
            # Container is still booting
        }
        Start-Sleep -Seconds 2
    }
    throw ("Timed out after {0}s waiting for {1} to report UP. Check: docker compose logs --tail 100 lead-api" -f $TimeoutSeconds, $healthUrl)
}

function Get-JavaMajorVersion {
    param([string]$JavaExe)
    if (-not (Test-Path $JavaExe) -and -not (Get-Command $JavaExe -ErrorAction SilentlyContinue)) {
        return 0
    }
    $res = Invoke-NativeCapture $JavaExe @('-version')
    if ($res.Output -match 'version "1\.(\d+)\.') {
        return [int]$Matches[1]
    }
    if ($res.Output -match 'version "(\d+)') {
        return [int]$Matches[1]
    }
    return 0
}

function Ensure-Java17Session {
    if (-not [string]::IsNullOrWhiteSpace($JavaHome)) {
        $customJava = Join-Path $JavaHome 'bin\java.exe'
        $major = Get-JavaMajorVersion $customJava
        if ($major -lt 17 -or -not (Test-Path (Join-Path $JavaHome 'bin\javac.exe'))) {
            throw ("Specified -JavaHome '{0}' is not a JDK 17+ (detected major version: {1})." -f $JavaHome, $major)
        }
        $env:JAVA_HOME = $JavaHome
        $env:PATH = (Join-Path $JavaHome 'bin') + ';' + $env:PATH
        Write-Host ("Using Java {0} from -JavaHome: {1}" -f $major, $JavaHome) -ForegroundColor Green
        return
    }

    # Maven reads JAVA_HOME before PATH; a 17+ java.exe on PATH (e.g. Oracle javapath) is not enough if JAVA_HOME is Java 8 or JRE-only.
    $pathMajor = Get-JavaMajorVersion 'java'
    $javaHomeMajor = 0
    $javaHomeHasJavac = $false
    if (-not [string]::IsNullOrWhiteSpace($env:JAVA_HOME)) {
        $javaHomeMajor = Get-JavaMajorVersion (Join-Path $env:JAVA_HOME 'bin\java.exe')
        $javaHomeHasJavac = Test-Path (Join-Path $env:JAVA_HOME 'bin\javac.exe')
    }

    if ($javaHomeMajor -ge 17 -and $javaHomeHasJavac) {
        if ($pathMajor -lt 17) {
            $env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
            Write-Host ("Using JDK {0} from JAVA_HOME ({1}) and prepended it to PATH." -f $javaHomeMajor, $env:JAVA_HOME) -ForegroundColor Green
        } else {
            Write-Host ("Active JAVA_HOME and PATH are Java {0}+ (OK)." -f $javaHomeMajor) -ForegroundColor Green
        }
        return
    }

    $searchRoots = @(
        'C:\Program Files\Java',
        'C:\Program Files\Eclipse Adoptium',
        'C:\Program Files\Microsoft',
        'C:\Program Files\Amazon Corretto',
        'C:\Program Files\BellSoft'
    )
    $candidates = @()
    foreach ($dir in $searchRoots) {
        if (-not (Test-Path $dir)) { continue }
        foreach ($sub in (Get-ChildItem -Path $dir -Directory -ErrorAction SilentlyContinue)) {
            $exe = Join-Path $sub.FullName 'bin\java.exe'
            $javac = Join-Path $sub.FullName 'bin\javac.exe'
            if ((Test-Path $exe) -and (Test-Path $javac)) {
                $maj = Get-JavaMajorVersion $exe
                if ($maj -ge 17) {
                    $candidates += [pscustomobject]@{ Major = $maj; Home = $sub.FullName }
                }
            }
        }
    }

    if ($candidates.Count -eq 0) {
        throw ("Active JAVA_HOME is '{0}' (Java {1}) and PATH java is {2}; no JDK 17+ was found in standard Windows directories. Pass -JavaHome 'C:\Path\To\jdk-21'." -f $env:JAVA_HOME, $javaHomeMajor, $pathMajor)
    }

    # Prefer Java 17 or 21, otherwise highest installed JDK >= 17
    $chosen = $candidates | Sort-Object -Property @{ Expression = { if ($_.Major -eq 17 -or $_.Major -eq 21) { 0 } else { 1 } } }, @{ Expression = { $_.Major }; Descending = $true } | Select-Object -First 1
    $prevHome = if ([string]::IsNullOrWhiteSpace($env:JAVA_HOME)) { '(unset)' } else { $env:JAVA_HOME }
    $env:JAVA_HOME = $chosen.Home
    $env:PATH = (Join-Path $chosen.Home 'bin') + ';' + $env:PATH
    Write-Host ("JAVA_HOME was {0} (Java {1}); switched this session to JDK {2} ({3})." -f $prevHome, $javaHomeMajor, $chosen.Major, $chosen.Home) -ForegroundColor Yellow
}

function Invoke-Init {
    Write-Section 'Initialize Local Environment & Hooks'
    Push-Location $script:RepoRoot
    try {
        $hooks = Invoke-NativeCapture 'git' @('config', '--local', '--get', 'core.hooksPath')
        if ($hooks.ExitCode -ne 0 -or $hooks.Output -ne 'tools/hooks') {
            & git config --local core.hooksPath tools/hooks
            if ($LASTEXITCODE -ne 0) { throw 'Failed to configure repo-local core.hooksPath.' }
            Write-Host 'Configured repo-local Git hook path: tools/hooks' -ForegroundColor Green
        } else {
            Write-Host 'Repo-local Git hook path already set: tools/hooks' -ForegroundColor Green
        }

        $localUser = (Invoke-NativeCapture 'git' @('config', '--local', '--get', 'user.name')).Output
        $localEmail = (Invoke-NativeCapture 'git' @('config', '--local', '--get', 'user.email')).Output
        if ([string]::IsNullOrWhiteSpace($localUser) -or [string]::IsNullOrWhiteSpace($localEmail)) {
            Write-Host 'Note: repo-local git user.name / user.email is not set yet. See docs/git-workflow.md before committing.' -ForegroundColor Yellow
        } else {
            Write-Host ("Repo-local Git identity: {0} <{1}>" -f $localUser, $localEmail) -ForegroundColor DarkGray
        }

        $ignored = Invoke-NativeCapture 'git' @('check-ignore', '.env')
        if ($ignored.ExitCode -ne 0 -or $ignored.Output -ne '.env') {
            throw 'Safety check failed: .env is not ignored by Git. Aborting before creating .env.'
        }
        Write-Host 'Verified .env is git-ignored.' -ForegroundColor Green

        if (Test-Path $script:EnvFile) {
            Write-Host 'Existing .env detected; leaving it untouched (never overwrites existing secrets).' -ForegroundColor Green
            $map = Read-EnvMap $script:EnvFile
            $bad = Get-MissingOrPlaceholderSecrets $map
            if ($bad.Count -gt 0) {
                Write-Host ("WARNING: .env still has placeholder/missing values for: {0}" -f ($bad -join ', ')) -ForegroundColor Yellow
            } else {
                Write-Host 'All required .env secrets are populated.' -ForegroundColor Green
            }
            return
        }

        if (-not (Test-Path $script:EnvExampleFile)) {
            throw ".env.example not found at $script:EnvExampleFile"
        }

        $lines = [System.IO.File]::ReadAllLines($script:EnvExampleFile)
        $outLines = New-Object System.Collections.Generic.List[string]
        foreach ($line in $lines) {
            $updated = $line
            foreach ($key in $script:RequiredSecretKeys) {
                if ($line -match ("^\s*{0}\s*=\s*change-me" -f [regex]::Escape($key))) {
                    $updated = "{0}={1}" -f $key, (New-RandomToken 40)
                    break
                }
            }
            $outLines.Add($updated)
        }
        Write-Utf8NoBom -Path $script:EnvFile -Text (($outLines -join "`r`n") + "`r`n")
        Write-Host 'Created .env from .env.example with freshly generated 40-character local secrets (values not printed).' -ForegroundColor Green
        Write-Host 'When configuring n8n Credentials, open .env locally to copy LEAD_EVENTS_WEBHOOK_TOKEN and ORCHBIZ_ADMIN_TOKEN.' -ForegroundColor DarkGray
    } finally {
        Pop-Location
    }
}

function Invoke-Up {
    if (-not (Test-Path $script:EnvFile)) {
        Invoke-Init
    }
    [void](Assert-EnvReady)
    Assert-DockerRunning

    Write-Section 'Start / Rebuild Local Docker Compose Stack'
    Push-Location $script:RepoRoot
    try {
        & docker compose config --quiet
        if ($LASTEXITCODE -ne 0) { throw 'docker compose config validation failed.' }

        & docker compose up -d --build
        if ($LASTEXITCODE -ne 0) { throw 'docker compose up failed.' }

        [void](Wait-ApiHealth -TimeoutSeconds 90)

        Write-Host ''
        & docker compose ps
        $n8nVer = Invoke-NativeCapture 'docker' @('compose', 'exec', '-T', 'n8n', 'n8n', '--version')
        if ($n8nVer.ExitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($n8nVer.Output)) {
            Write-Host ("n8n container version: {0}" -f $n8nVer.Output) -ForegroundColor Cyan
        }
    } finally {
        Pop-Location
    }
}

function Invoke-Smoke {
    $envMap = Assert-EnvReady
    Write-Section 'Run End-to-End Lead API Smoke Test'
    $prevToken = $env:ORCHBIZ_ADMIN_TOKEN
    $hadPrev = Test-Path Env:ORCHBIZ_ADMIN_TOKEN
    try {
        $env:ORCHBIZ_ADMIN_TOKEN = $envMap['ORCHBIZ_ADMIN_TOKEN']
        $smokeArgs = @{ BaseUrl = $BaseUrl }
        if ($SkipNotification) { $smokeArgs['SkipNotification'] = $true }
        & $script:SmokeScript @smokeArgs
        if ($LASTEXITCODE -ne 0) {
            throw ("lead-api-smoke.ps1 exited with code {0}." -f $LASTEXITCODE)
        }
    } finally {
        if ($hadPrev) {
            $env:ORCHBIZ_ADMIN_TOKEN = $prevToken
        } else {
            Remove-Item Env:ORCHBIZ_ADMIN_TOKEN -ErrorAction SilentlyContinue
        }
    }
}

function Set-WebhookTargetAndRecreateApi {
    param([string]$TargetUrl, [string]$ModeLabel)
    [void](Assert-EnvReady)
    Assert-DockerRunning

    Write-Section ("Configure Webhook Targets ({0})" -f $ModeLabel)
    $lines = [System.IO.File]::ReadAllLines($script:EnvFile)
    $hasActive = $false
    foreach ($line in $lines) {
        if ($line -match '^\s*LEAD_EVENTS_WEBHOOK_URL\s*=') {
            $hasActive = $true
            break
        }
    }
    $outLines = New-Object System.Collections.Generic.List[string]
    $replaced = $false
    foreach ($line in $lines) {
        if ($hasActive) {
            if ($line -match '^\s*LEAD_EVENTS_WEBHOOK_URL\s*=') {
                if (-not $replaced) {
                    $outLines.Add("LEAD_EVENTS_WEBHOOK_URL=$TargetUrl")
                    $replaced = $true
                }
            } else {
                $outLines.Add($line)
            }
        } elseif (-not $replaced -and $line -match '^\s*#\s*LEAD_EVENTS_WEBHOOK_URL\s*=') {
            $outLines.Add("LEAD_EVENTS_WEBHOOK_URL=$TargetUrl")
            $replaced = $true
        } else {
            $outLines.Add($line)
        }
    }
    if (-not $replaced) {
        $outLines.Add("LEAD_EVENTS_WEBHOOK_URL=$TargetUrl")
    }
    Write-Utf8NoBom -Path $script:EnvFile -Text (($outLines -join "`r`n") + "`r`n")
    Write-Host ("Updated .env LEAD_EVENTS_WEBHOOK_URL = {0}" -f $TargetUrl) -ForegroundColor Green

    Push-Location $script:RepoRoot
    try {
        & docker compose up -d lead-api
        if ($LASTEXITCODE -ne 0) { throw 'Failed to recreate lead-api container.' }
        [void](Wait-ApiHealth -TimeoutSeconds 60)
    } finally {
        Pop-Location
    }
}

function Invoke-VerifyPersistence {
    $envMap = Assert-EnvReady
    Assert-DockerRunning

    Write-Section 'Verify Persistence Across Restart & PostgreSQL Backup'
    Push-Location $script:RepoRoot
    try {
        & docker compose restart
        if ($LASTEXITCODE -ne 0) { throw 'docker compose restart failed.' }
        [void](Wait-ApiHealth -TimeoutSeconds 90)

        $headers = @{ Authorization = ("Bearer {0}" -f $envMap['ORCHBIZ_ADMIN_TOKEN']) }
        $leadsUrl = ($BaseUrl.TrimEnd('/')) + '/api/admin/tenants/smoke-test-tenant/leads?limit=5'
        $resp = Invoke-RestMethod -Uri $leadsUrl -Headers $headers -TimeoutSec 15
        $items = @($resp.items)
        Write-Host ("Persisted smoke-test-tenant leads returned: {0}" -f $items.Count) -ForegroundColor Green
        foreach ($item in $items) {
            Write-Host ("  - leadId={0}  notificationStatus={1}  classificationStatus={2}" -f $item.leadId, $item.notificationStatus, $item.classificationStatus)
        }

        $pgUser = if ($envMap.ContainsKey('POSTGRES_USER') -and -not [string]::IsNullOrWhiteSpace($envMap['POSTGRES_USER'])) { $envMap['POSTGRES_USER'] } else { 'orchbiz' }
        $tmpFile = Join-Path $env:TEMP ("orchbiz-backup-test-{0}.sql" -f (Get-Date -Format 'yyyyMMddHHmmss'))
        try {
            $cmdLine = 'docker compose exec -T postgres pg_dump -U {0} orchbiz > "{1}"' -f $pgUser, $tmpFile
            & cmd.exe /c $cmdLine
            if ($LASTEXITCODE -ne 0) { throw 'pg_dump failed.' }
            $bytes = (Get-Item $tmpFile).Length
            if ($bytes -le 0) { throw 'pg_dump wrote 0 bytes.' }
            Write-Host ("PostgreSQL pg_dump backup check passed ({0} bytes written and cleaned up)." -f $bytes) -ForegroundColor Green
        } finally {
            if (Test-Path $tmpFile) { Remove-Item $tmpFile -Force -ErrorAction SilentlyContinue }
        }
    } finally {
        Pop-Location
    }
}

function Invoke-PutJsonUtf8 {
    param(
        [string]$Uri,
        [hashtable]$Headers,
        [hashtable]$Payload
    )
    # Windows PowerShell 5.1 encodes string bodies as Windows-1252 even with charset=utf-8; pass raw UTF-8 bytes.
    $json = $Payload | ConvertTo-Json -Depth 6
    $bodyBytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    return Invoke-RestMethod -Method Put -Uri $Uri -Headers $Headers -ContentType 'application/json; charset=utf-8' -Body $bodyBytes -TimeoutSec 15
}

function Invoke-RegisterDemoTenant {
    $envMap = Assert-EnvReady
    Write-Section 'Register Fictional Demo Tenant (example-learning-studio)'
    $headers = @{ Authorization = ("Bearer {0}" -f $envMap['ORCHBIZ_ADMIN_TOKEN']) }
    $payload = @{
        displayName       = 'Example Learning Studio'
        requiredFields    = @('full_name', 'email', 'course_interest')
        dedupeWindowHours = 24
        active            = $true
    }
    $uri = ($BaseUrl.TrimEnd('/')) + '/api/admin/tenants/example-learning-studio'
    $res = Invoke-PutJsonUtf8 -Uri $uri -Headers $headers -Payload $payload
    Write-Host ("Registered tenant: {0} ({1})" -f $res.id, $res.displayName) -ForegroundColor Green
    Write-Host ''
    Write-Host 'Next (optional Step 7 Angular preview in a second terminal):' -ForegroundColor Cyan
    Write-Host '  Set-Location .\catalogue\websites\business-landing-page\template'
    Write-Host '  npm ci'
    Write-Host '  npm start'
    Write-Host 'Then open http://localhost:4200 and submit a fictional enquiry.'
}

function Invoke-RegisterLaCremeTenant {
    $contactPath = Join-Path $script:RepoRoot 'catalogue\websites\business-landing-page\template\public\assets\demos\lacreme\contact.json'
    if (-not (Test-Path -LiteralPath $contactPath -PathType Leaf)) {
        throw 'La Crème contact configuration is missing. Follow docs\lacreme-setup-and-demo-guide.md before registering the tenant.'
    }
    $contact = Get-Content -LiteralPath $contactPath -Encoding UTF8 -Raw | ConvertFrom-Json
    if ($contact.ownerName -isnot [string] -or [string]::IsNullOrWhiteSpace($contact.ownerName)) {
        throw 'La Crème contact configuration requires a non-empty ownerName.'
    }
    $envMap = Assert-EnvReady
    Write-Section 'Register La Crème Pre-Order Demo Tenant (lacreme)'
    $headers = @{ Authorization = ("Bearer {0}" -f $envMap['ORCHBIZ_ADMIN_TOKEN']) }
    $payload = @{
        displayName       = 'La Crème by ' + $contact.ownerName.Trim()
        requiredFields    = @('full_name', 'email', 'phone', 'items_summary', 'total_inr', 'delivery_date', 'delivery_slot')
        emailField        = 'email'
        phoneField        = 'phone'
        dedupeWindowHours = 0
        active            = $true
        allowedIntents    = @('after-hours-preorder', 'custom-order', 'delivery-question', 'other')
    }
    $uri = ($BaseUrl.TrimEnd('/')) + '/api/admin/tenants/lacreme'
    $res = Invoke-PutJsonUtf8 -Uri $uri -Headers $headers -Payload $payload
    Write-Host ("Registered tenant: {0} ({1})" -f $res.id, $res.displayName) -ForegroundColor Green
    Write-Host 'dedupeWindowHours=0 so repeat demo orders trigger fresh emails & Google Sheet rows.' -ForegroundColor DarkGray
    Write-Host ''
    Write-Host 'Next: launch the pre-order page and open http://localhost:4200/lacreme' -ForegroundColor Cyan
    Write-Host '  Set-Location .\catalogue\websites\business-landing-page\template'
    Write-Host '  npm start'
}

function Invoke-Inspect {
    $envMap = Assert-EnvReady
    Write-Section 'Inspect Recent Leads & Stored Drafts'
    $headers = @{ Authorization = ("Bearer {0}" -f $envMap['ORCHBIZ_ADMIN_TOKEN']) }
    $apiBase = $BaseUrl.TrimEnd('/')
    foreach ($tenant in @('smoke-test-tenant', 'example-learning-studio', 'lacreme')) {
        try {
            $resp = Invoke-RestMethod -Uri ("$apiBase/api/admin/tenants/$tenant/leads?limit=3") -Headers $headers -TimeoutSec 15
        } catch {
            Write-Host ("Tenant {0}: not registered or unreachable" -f $tenant) -ForegroundColor DarkGray
            continue
        }
        $items = @($resp.items)
        Write-Host ("Tenant {0}: {1} total lead(s), showing latest {2}" -f $tenant, $resp.total, $items.Count) -ForegroundColor Cyan
        foreach ($item in $items) {
            Write-Host ("  Lead {0} | notification={1} | classification={2}" -f $item.leadId, $item.notificationStatus, $item.classificationStatus)
            $draftResp = Invoke-RestMethod -Uri ("$apiBase/api/admin/tenants/$tenant/leads/$($item.leadId)/drafts") -Headers $headers -TimeoutSec 15
            $draftItems = @($draftResp.items)
            if ($draftItems.Count -eq 0) {
                Write-Host '    Drafts: (none)' -ForegroundColor DarkGray
            } else {
                foreach ($d in $draftItems) {
                    Write-Host ("    Draft {0} | source={1} | status={2} | channel={3} | subject={4}" -f $d.draftId, $d.source, $d.status, $d.channel, $d.subject) -ForegroundColor Green
                }
            }
        }
    }
}

function Invoke-TestJava {
    Write-Section 'Run Lead API Tests, Workflow Tests & Secret Scan (Java 17+ Session)'
    Ensure-Java17Session
    Push-Location $script:RepoRoot
    try {
        & mvn -B -f platform\lead-api\pom.xml test
        if ($LASTEXITCODE -ne 0) { throw 'lead-api Maven tests failed.' }

        if (Get-Command 'node' -ErrorAction SilentlyContinue) {
            & node tools\workflow-tests\code-nodes.test.js
            if ($LASTEXITCODE -ne 0) { throw 'workflow code-node tests failed.' }
        }

        & (Join-Path $PSScriptRoot 'orchbiz.ps1') scan-secrets .
        if ($LASTEXITCODE -ne 0) { throw 'orchbiz scan-secrets reported findings.' }
        Write-Host 'Lead API tests, workflow checks, and secret scan passed.' -ForegroundColor Green
    } finally {
        Pop-Location
    }
}

function Invoke-Status {
    Write-Section 'Local Environment & Compose Status'
    Push-Location $script:RepoRoot
    try {
        $branch = (Invoke-NativeCapture 'git' @('rev-parse', '--abbrev-ref', 'HEAD')).Output
        $commit = (Invoke-NativeCapture 'git' @('rev-parse', '--short', 'HEAD')).Output
        Write-Host ("Git:            {0} @ {1}" -f $branch, $commit)

        $hasDocker = [bool](Get-Command 'docker' -ErrorAction SilentlyContinue)
        $dockerVer = if ($hasDocker) { (Invoke-NativeCapture 'docker' @('--version')).Output } else { '(not installed)' }
        $composeVer = if ($hasDocker) { (Invoke-NativeCapture 'docker' @('compose', 'version')).Output } else { '(not installed)' }
        $javaMajor = Get-JavaMajorVersion 'java'
        $mvnRes = Invoke-NativeCapture 'mvn' @('-v')
        $mvnLine = if ($mvnRes.ExitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($mvnRes.Output)) { ($mvnRes.Output -split "`r?`n" | Select-Object -First 1) } else { '(not found on PATH)' }
        $nodeRes = Invoke-NativeCapture 'node' @('--version')
        $nodeVer = if ($nodeRes.ExitCode -eq 0) { $nodeRes.Output } else { '(not installed)' }
        $npmRes = Invoke-NativeCapture 'npm' @('--version')
        $npmVer = if ($npmRes.ExitCode -eq 0) { $npmRes.Output } else { '(not installed)' }

        Write-Host ("Docker:         {0}" -f $dockerVer)
        Write-Host ("Compose:        {0}" -f $composeVer)
        Write-Host ("Default Java:   major {0} (script auto-detects JDK 17+ for test-java)" -f $javaMajor)
        Write-Host ("Maven:          {0}" -f $mvnLine)
        Write-Host ("Node / npm:     {0} / {1}" -f $nodeVer, $npmVer)

        if (Test-Path $script:EnvFile) {
            $map = Read-EnvMap $script:EnvFile
            $bad = Get-MissingOrPlaceholderSecrets $map
            $secretState = if ($bad.Count -eq 0) { 'all required secrets populated (redacted)' } else { 'placeholders remaining: ' + ($bad -join ', ') }
            $webhookUrl = if ($map.ContainsKey('LEAD_EVENTS_WEBHOOK_URL')) { $map['LEAD_EVENTS_WEBHOOK_URL'] } else { '(default) ' + $script:SingleWebhookUrl }
            Write-Host (".env:           present ({0})" -f $secretState)
            Write-Host ("Webhook URLs:   {0}" -f $webhookUrl)
        } else {
            Write-Host '.env:           missing (run init or up)' -ForegroundColor Yellow
        }

        if ($hasDocker) {
            $dockerUp = Invoke-NativeCapture 'docker' @('info', '--format', '{{.ServerVersion}}')
            if ($dockerUp.ExitCode -eq 0) {
                Write-Host ''
                & docker compose ps
                $n8nVer = Invoke-NativeCapture 'docker' @('compose', 'exec', '-T', 'n8n', 'n8n', '--version')
                if ($n8nVer.ExitCode -eq 0 -and -not [string]::IsNullOrWhiteSpace($n8nVer.Output)) {
                    Write-Host ("n8n version:    {0}" -f $n8nVer.Output)
                }
                try {
                    $health = Invoke-RestMethod -Uri (($BaseUrl.TrimEnd('/')) + '/actuator/health') -TimeoutSec 3
                    Write-Host ("API health:     {0}" -f $health.status) -ForegroundColor Green
                } catch {
                    Write-Host 'API health:     unreachable (stack stopped or booting)' -ForegroundColor Yellow
                }
            } else {
                Write-Host 'Docker Engine:  not running' -ForegroundColor Yellow
            }
        } else {
            Write-Host 'Docker Engine:  not installed on this device' -ForegroundColor Yellow
        }
    } finally {
        Pop-Location
    }
}

function Invoke-Stop {
    Assert-DockerRunning
    Write-Section 'Stop Compose Stack (Volumes Preserved)'
    Push-Location $script:RepoRoot
    try {
        & docker compose stop
        if ($LASTEXITCODE -ne 0) { throw 'docker compose stop failed.' }
        Write-Host 'Stack stopped. PostgreSQL and n8n volumes are preserved.' -ForegroundColor Green
    } finally {
        Pop-Location
    }
}

function Invoke-Dispatch {
    param([string]$SelectedAction)
    switch ($SelectedAction) {
        'init'                 { Invoke-Init }
        'up'                   { Invoke-Up }
        'smoke'                { Invoke-Smoke }
        'enable-classify'      { Set-WebhookTargetAndRecreateApi -TargetUrl $script:DualWebhookUrl -ModeLabel 'notify-business-owner + classify-enquiry' }
        'disable-classify'     { Set-WebhookTargetAndRecreateApi -TargetUrl $script:SingleWebhookUrl -ModeLabel 'notify-business-owner only' }
        'verify-persistence'   { Invoke-VerifyPersistence }
        'register-demo-tenant' { Invoke-RegisterDemoTenant }
        'register-lacreme-tenant' { Invoke-RegisterLaCremeTenant }
        'inspect'              { Invoke-Inspect }
        'test-java'            { Invoke-TestJava }
        'status'               { Invoke-Status }
        'stop'                 { Invoke-Stop }
        default                { throw "Unknown action: $SelectedAction" }
    }
}

function Invoke-Menu {
    while ($true) {
        Write-Host ''
        Write-Host '=======================================================' -ForegroundColor Cyan
        Write-Host '  OrchBiz Local Stack Helper (Docker Compose & Tests)' -ForegroundColor Cyan
        Write-Host '=======================================================' -ForegroundColor Cyan
        Write-Host '  1) init                 - Setup hooks & create .env (safe; never overwrites)'
        Write-Host '  2) up                   - Build & start Compose stack, wait for /actuator/health'
        Write-Host '  3) smoke                - Run lead-api-smoke.ps1 (uses .env admin token)'
        Write-Host '  4) enable-classify      - Add classify-enquiry webhook to .env & recreate lead-api'
        Write-Host '  5) disable-classify     - Revert .env to lead-events webhook only & recreate lead-api'
        Write-Host '  6) verify-persistence   - Restart stack, check persisted leads & run pg_dump'
        Write-Host '  7) register-demo-tenant - Register example-learning-studio for Angular check'
        Write-Host '  8) inspect              - Show latest leads & saved drafts (verify draft-follow-up)'
        Write-Host '  9) test-java            - Run lead-api mvn test, workflow tests + secret scan'
        Write-Host ' 10) status               - Show versions, Compose status, health & webhook targets'
        Write-Host ' 11) stop                 - Stop containers (keeps PostgreSQL & n8n data)'
        Write-Host ' 12) register-lacreme-tenant - Register La Crème after-hours pre-order tenant (lacreme)'
        Write-Host '  Q) Quit'
        Write-Host ''
        $choice = (Read-Host 'Select an option').Trim()
        if ($choice -match '^(q|quit|exit)$') { break }

        $map = @{
            '1'  = 'init'
            '2'  = 'up'
            '3'  = 'smoke'
            '4'  = 'enable-classify'
            '5'  = 'disable-classify'
            '6'  = 'verify-persistence'
            '7'  = 'register-demo-tenant'
            '8'  = 'inspect'
            '9'  = 'test-java'
            '10' = 'status'
            '11' = 'stop'
            '12' = 'register-lacreme-tenant'
        }
        $mapped = if ($map.ContainsKey($choice)) { $map[$choice] } else { $choice }
        try {
            Invoke-Dispatch $mapped
        } catch {
            Write-Host ("ERROR: {0}" -f $_.Exception.Message) -ForegroundColor Red
        }
    }
}

try {
    if ($Action -eq 'menu') {
        Invoke-Menu
    } else {
        Invoke-Dispatch $Action
    }
    exit 0
} catch {
    Write-Host ("ERROR: {0}" -f $_.Exception.Message) -ForegroundColor Red
    exit 1
}
