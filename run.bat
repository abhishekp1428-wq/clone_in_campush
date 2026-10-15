@echo off
REM Campus Crush - Unified Run Script (Windows Command Prompt)
REM Usage: run.bat

set SCRIPT_DIR=%~dp0
set "PATH=C:\Program Files\nodejs;%PATH%"

echo ==========================================================
echo            CAMPUS CRUSH - STARTING APPLICATION
echo ==========================================================

REM Start docker if available
where docker >nul 2>nul
if %errorlevel% equ 0 (
    echo [*] Checking docker infrastructure...
    docker compose up -d postgres valkey mailpit object-storage 2>nul
)

REM Run migrations
echo [*] Applying migrations...
"%SCRIPT_DIR%backend\.venv\Scripts\python.exe" -m alembic -c "%SCRIPT_DIR%backend\alembic.ini" upgrade head 2>nul

REM Launch Frontend in separate window
echo [*] Launching Frontend dev server...
start "Campus Crush Frontend (Vite)" cmd /k "cd /d "%SCRIPT_DIR%frontend" && npm run dev"

echo.
echo ----------------------------------------------------------
echo   Frontend Web:   http://localhost:5173
echo   API Server:     http://127.0.0.1:8000
echo   Swagger Docs:   http://127.0.0.1:8000/docs
echo   Mailpit (SMTP): http://localhost:8025
echo   Object Storage: http://localhost:9001
echo   Healthz:        http://127.0.0.1:8000/healthz
echo ----------------------------------------------------------
echo Press Ctrl+C to stop the API server.
echo.

cd /d "%SCRIPT_DIR%backend"
.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload
