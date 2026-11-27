# Builds the capture helper used by the desktop app (apps/recorder/resources/bin/ang-capture.exe).
# Self-contained: users need only Npcap, no Python.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python -m pip install -q -r requirements.txt pyinstaller
.\.venv\Scripts\python -m PyInstaller --onefile --name ang-capture --distpath ..\apps\recorder\resources\bin --workpath .build --specpath .build --noconfirm --log-level WARN record.py
Write-Host "OK: apps\recorder\resources\bin\ang-capture.exe"
