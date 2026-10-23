@echo off
REM Campus Crush - start everything for local development.
REM Usage: run.bat
REM
REM This only hands over to run.ps1, so the two can never drift apart. The
REM PowerShell script does the work: Docker, migrations, the photo bucket, the
REM web app and the API, and it stops with a clear message if any of them fail.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1"
