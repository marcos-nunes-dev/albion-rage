# Builds the standalone capture diagnostic (dist-diagnose/albion-rage-diagnostico.exe) to send to a
# player whose recording fails behind ExitLag, NoPing or a VPN. Needs only Npcap on their PC.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python -m PyInstaller --onefile --console --name albion-rage-diagnostico --distpath dist-diagnose --workpath .build --specpath .build --noconfirm --log-level WARN diagnose.py
Write-Host "OK: recorder-py\dist-diagnose\albion-rage-diagnostico.exe"
