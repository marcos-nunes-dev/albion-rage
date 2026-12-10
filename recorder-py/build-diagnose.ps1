# Builds the standalone capture diagnostic (dist-diagnose/albion-rage-diagnostico/albion-rage-diagnostico.exe)
# to send to a player whose recording fails behind ExitLag, NoPing or a VPN. Needs only Npcap on their PC.
# Same packaging as the app's helper (build-helper.ps1): a folder (--onedir, zip it to send), no UPX and a
# version resource naming the app. A one-file exe unpacks itself into %TEMP% at every start, what
# antivirus behaviour engines read as a dropper.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path .venv)) { python -m venv .venv }
.\.venv\Scripts\python -m pip install -q -r requirements.txt pyinstaller
if ($LASTEXITCODE -ne 0) { throw "pip falhou ($LASTEXITCODE)" }

$version = (Get-Content ..\apps\recorder\package.json -Raw | ConvertFrom-Json).version
$parts = ($version -split '[.-]')[0..2] + '0'
$tuple = ($parts | ForEach-Object { [int]$_ }) -join ', '
New-Item -ItemType Directory -Force .build | Out-Null
@"
VSVersionInfo(
  ffi=FixedFileInfo(filevers=($tuple), prodvers=($tuple), mask=0x3f, flags=0x0, OS=0x40004, fileType=0x1, subtype=0x0, date=(0, 0)),
  kids=[
    StringFileInfo([StringTable('040904B0', [
      StringStruct('CompanyName', 'Albion Rage'),
      StringStruct('FileDescription', 'Albion Rage capture diagnostic'),
      StringStruct('FileVersion', '$version'),
      StringStruct('InternalName', 'albion-rage-diagnostico'),
      StringStruct('LegalCopyright', 'GPL-2.0-or-later'),
      StringStruct('OriginalFilename', 'albion-rage-diagnostico.exe'),
      StringStruct('ProductName', 'Albion Rage'),
      StringStruct('ProductVersion', '$version')])]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
"@ | Set-Content -Encoding utf8 .build\version-diagnose.txt

.\.venv\Scripts\python -m PyInstaller --onedir --noupx --console --name albion-rage-diagnostico --version-file "$($PSScriptRoot -replace '\\', '/')/.build/version-diagnose.txt" --distpath dist-diagnose --workpath .build --specpath .build --noconfirm --log-level WARN diagnose.py
if ($LASTEXITCODE -ne 0) { throw "PyInstaller falhou ($LASTEXITCODE)" }
Write-Host "OK: recorder-py\dist-diagnose\albion-rage-diagnostico\albion-rage-diagnostico.exe (zip the folder to send)"
