# Campus Crush - Unified Run Script (PowerShell)
# Usage: .\run.ps1

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ScriptDir

# Add Node.js, Python, and local tools to session PATH
$env:Path = "C:\Users\asus\AppData\Roaming\uv\python\cpython-3.11.9-windows-x86_64-none;C:\Users\asus\AppData\Roaming\uv\python\cpython-3.11.9-windows-x86_64-none\Scripts;C:\Program Files\nodejs;$env:LOCALAPPDATA\Microsoft\WindowsApps;$env:Path"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "           CAMPUS CRUSH - STARTING APPLICATION            " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$BackendDir = Join-Path $ScriptDir "backend"
$FrontendDir = Join-Path $ScriptDir "frontend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

# 1. Virtual environment check
if (-not (Test-Path $VenvPython)) {
    Write-Host "[!] Virtual environment not found in backend\.venv. Initializing..." -ForegroundColor Yellow
    $UvExe = "C:\Users\asus\.local\bin\uv.exe"
    if (Test-Path $UvExe) {
        & $UvExe sync --directory $BackendDir
    } else {
        Write-Error "Python virtual environment not found and uv is not in C:\Users\asus\.local\bin\uv.exe."
    }
}

# 2. Start Docker containers if Docker is available
$DockerDesktopExe = "C:\Program Files\Docker\Docker\Docker Desktop.exe"
if (Get-Command docker -ErrorAction SilentlyContinue) {
    try {
        $dockerCheck = docker ps 2>&1
        if ($LASTEXITCODE -ne 0 -and (Test-Path $DockerDesktopExe)) {
            Write-Host "[*] Launching Docker Desktop engine..." -ForegroundColor Yellow
            Start-Process $DockerDesktopExe
            Write-Host "[i] Waiting briefly for Docker daemon..." -ForegroundColor Gray
            for ($i = 0; $i -lt 10; $i++) {
                Start-Sleep -Seconds 1
                docker ps 2>&1 | Out-Null
                if ($LASTEXITCODE -eq 0) { break }
            }
        }
        docker ps 2>&1 | Out-Null
        if ($LASTEXITCODE -eq 0) {
            Write-Host "[*] Docker daemon is ready! Starting services (Postgres, Valkey, Mailpit SMTP, Storage)..." -ForegroundColor Green
            docker compose up -d postgres valkey mailpit object-storage
        } else {
            Write-Host "[i] Docker daemon not yet responding. Starting app in local mode..." -ForegroundColor Gray
            Write-Host "[i] (To use Docker: open Docker Desktop from the Windows Start menu)" -ForegroundColor DarkGray
        }
    } catch {
        Write-Host "[!] Could not start Docker services: $_" -ForegroundColor Yellow
    }
} else {
    Write-Host "[i] Docker CLI not found. Starting server with current environment..." -ForegroundColor Gray
}

# 3. Run Alembic migrations if DB is up
Write-Host "[*] Checking database migrations..." -ForegroundColor Green
Push-Location $BackendDir
try {
    & $VenvPython -m alembic upgrade head
} catch {
    Write-Host "[i] Note: Database migrations will apply when PostgreSQL is running." -ForegroundColor Yellow
}
Pop-Location

# 4. Launch Frontend Dev Server in companion process
$NpmCmd = "C:\Program Files\nodejs\npm.cmd"
if (Test-Path $NpmCmd) {
    Write-Host "[*] Starting Frontend dev server (Vite)..." -ForegroundColor Green
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$Host.UI.RawUI.WindowTitle='Campus Crush Frontend (Vite)'; cd '$FrontendDir'; & '$NpmCmd' run dev"
}

# 5. Print access information
Write-Host ""
Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  Frontend Web:   http://localhost:5173" -ForegroundColor Cyan
Write-Host "  API Server:     http://127.0.0.1:8000" -ForegroundColor Green
Write-Host "  Swagger Docs:   http://127.0.0.1:8000/docs" -ForegroundColor Green
Write-Host "  Mailpit (SMTP): http://localhost:8025" -ForegroundColor Magenta
Write-Host "  Object Storage: http://localhost:9001" -ForegroundColor Yellow
Write-Host "  Healthz:        http://127.0.0.1:8000/healthz" -ForegroundColor Green
Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "Press Ctrl+C to stop the API server." -ForegroundColor Yellow
Write-Host ""

# 6. Start Uvicorn Backend Server in current process
Push-Location $BackendDir
& $VenvPython -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload
Pop-Location
