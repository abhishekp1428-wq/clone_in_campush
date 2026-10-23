# Campus Crush - start everything for local development.
# Usage: .\run.ps1
#
# Brings up PostgreSQL, Valkey, Mailpit and the S3 store in Docker, applies the
# migrations, creates the photo bucket, opens the web app in a second window and
# runs the API in this one.
#
# It stops with a clear message instead of carrying on when something the API
# needs is missing. Starting the web app against an API that crashed on boot is
# exactly what produces "connect ECONNREFUSED 127.0.0.1:8000" on the login
# screen, with nothing on screen saying why.

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend = Join-Path $Root "backend"
$Frontend = Join-Path $Root "frontend"
$Python = Join-Path $Backend ".venv\Scripts\python.exe"
$Compose = Join-Path $Backend "docker-compose.yml"
$EnvFile = Join-Path $Backend ".env"

function Step($text) { Write-Host "[*] $text" -ForegroundColor Cyan }
function Note($text) { Write-Host "    $text" -ForegroundColor DarkGray }
function Fail($text, $hint) {
    Write-Host ""
    Write-Host "[x] $text" -ForegroundColor Red
    if ($hint) { Write-Host "    $hint" -ForegroundColor Yellow }
    exit 1
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "                 CAMPUS CRUSH - LOCAL DEV                 " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Python environment -------------------------------------------------------
if (-not (Test-Path $Python)) {
    Step "Creating the Python environment (first run only)"
    $uv = Get-Command uv -ErrorAction SilentlyContinue
    if (-not $uv) {
        Fail "backend\.venv is missing and 'uv' is not on PATH." `
             "Install uv (https://docs.astral.sh/uv/), then run this script again."
    }
    & uv sync --frozen --directory $Backend
}

# 2. Local settings -----------------------------------------------------------
# The API refuses to start without these (DATABASE_URL, AUTH_SECRET, the media
# bucket...). backend\.env is gitignored; this writes one from the template with
# fresh random secrets, so a new checkout works without hand-editing.
if (-not (Test-Path $EnvFile)) {
    Step "Writing backend\.env for local development"
    & $Python -c @"
import re, secrets
from pathlib import Path
t = Path(r'$Backend\.env.example').read_text(encoding='utf-8')
t = re.sub(r'^AUTH_SECRET=.*$', 'AUTH_SECRET=' + secrets.token_urlsafe(48), t, flags=re.M)
t = re.sub(r'^FIELD_ENCRYPTION_KEYS=.*$', 'FIELD_ENCRYPTION_KEYS=k1:' + secrets.token_urlsafe(40), t, flags=re.M)
t = re.sub(r'^(RAZORPAY_[A-Z_]+=)\s*$', r'# \1', t, flags=re.M)
Path(r'$EnvFile').write_text(t, encoding='utf-8')
"@
}

# 3. Docker -------------------------------------------------------------------
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Fail "Docker is not installed." "Install Docker Desktop: https://www.docker.com/products/docker-desktop/"
}
docker info *> $null
if ($LASTEXITCODE -ne 0) {
    $desktop = "C:\Program Files\Docker\Docker\Docker Desktop.exe"
    if (Test-Path $desktop) {
        Step "Starting Docker Desktop"
        Start-Process $desktop
    }
    # Docker Desktop routinely takes a minute or two to bring its engine up.
    Note "Waiting for the Docker engine (this can take a couple of minutes)..."
    $ready = $false
    for ($i = 0; $i -lt 90; $i++) {
        Start-Sleep -Seconds 2
        docker info *> $null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    }
    if (-not $ready) {
        Fail "The Docker engine did not start within 3 minutes." `
             "Open Docker Desktop, wait until it says 'Engine running', then run this again."
    }
}

Step "Starting PostgreSQL, Valkey, Mailpit and the S3 store"
docker compose -f $Compose up -d
if ($LASTEXITCODE -ne 0) { Fail "docker compose could not start the services." }

Note "Waiting for PostgreSQL to accept connections..."
$healthy = $false
for ($i = 0; $i -lt 60; $i++) {
    $state = docker inspect -f "{{.State.Health.Status}}" campus-crush-postgres-1 2>$null
    if ($state -eq "healthy") { $healthy = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $healthy) { Fail "PostgreSQL did not become healthy." "Check: docker compose -f backend\docker-compose.yml logs postgres" }

# A container can be healthy while Docker Desktop's port proxy has failed to
# publish it to Windows — it happens after Docker Desktop restarts. The API then
# sees "connection refused" on a database that is plainly running. Recreating
# the two containers rebinds the ports.
function Test-Port($port) {
    $client = New-Object Net.Sockets.TcpClient
    try { $client.Connect("127.0.0.1", $port); return $true } catch { return $false } finally { $client.Dispose() }
}
if (-not ((Test-Port 5432) -and (Test-Port 6379))) {
    Note "PostgreSQL/Valkey are running but not reachable from Windows; recreating them..."
    docker compose -f $Compose up -d --force-recreate postgres valkey
    for ($i = 0; $i -lt 60; $i++) {
        if ((Test-Port 5432) -and (Test-Port 6379)) { break }
        Start-Sleep -Seconds 1
    }
    if (-not ((Test-Port 5432) -and (Test-Port 6379))) {
        Fail "PostgreSQL or Valkey is still not reachable on 127.0.0.1." `
             "Restart Docker Desktop, then run this again."
    }
}

# 4. Database and bucket ------------------------------------------------------
Step "Applying database migrations"
Push-Location $Backend
try {
    & $Python -m alembic upgrade head
    if ($LASTEXITCODE -ne 0) { throw "alembic exited with $LASTEXITCODE" }
    Step "Making sure the photo bucket exists"
    & $Python -m app.cli media setup-local-bucket
} catch {
    Pop-Location
    Fail "Setting up the database failed: $_"
}
Pop-Location

# 5. Web app ------------------------------------------------------------------
$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npm) { Fail "npm was not found." "Install Node.js 20.19 or newer." }
if (-not (Test-Path (Join-Path $Frontend "node_modules"))) {
    Step "Installing web app dependencies (first run only)"
    Push-Location $Frontend; & $npm install; Pop-Location
}
Step "Opening the web app in a new window"
Start-Process powershell -ArgumentList "-NoExit", "-Command", `
    "`$Host.UI.RawUI.WindowTitle='Campus Crush - web app'; Set-Location '$Frontend'; & '$npm' run dev"

Write-Host ""
Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Web app:      http://localhost:5173" -ForegroundColor Cyan
Write-Host "  API:          http://127.0.0.1:8000   (docs: /docs)" -ForegroundColor Green
Write-Host "  Sign-in mail: http://localhost:8025   (your codes land here)" -ForegroundColor Magenta
Write-Host "  S3 console:   http://localhost:9001" -ForegroundColor Yellow
Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Ctrl+C stops the API. Docker keeps running; stop it with" -ForegroundColor DarkGray
Write-Host "  docker compose -f backend\docker-compose.yml down" -ForegroundColor DarkGray
Write-Host ""

# 6. API (this window) --------------------------------------------------------
Push-Location $Backend
& $Python -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload
Pop-Location
