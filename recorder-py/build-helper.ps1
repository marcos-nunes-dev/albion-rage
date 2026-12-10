# Builds the capture helper used by the desktop app (apps/recorder/resources/bin/ang-capture/ang-capture.exe).
# Self-contained: users need only Npcap, no Python.
# A folder (--onedir), not --onefile: a one-file exe unpacks itself into %TEMP% and runs from there at
# every start, what antivirus behaviour engines read as a dropper (Kaspersky PDM:Trojan.Win32.Generic on
# 0.9.5). No UPX (packed exes look worse) and a version resource naming the app (a blank one looks worse too).
# tkinter (pulled in by PyInstaller's stdlib scan, never used: record.py imports only scapy's capture) stays out,
# and so do the C modules scapy's capture never loads: TLS/hashes (_ssl, _hashlib and their libcrypto/libssl),
# unicodedata, _decimal (scapy.utils imports decimal, which falls back to its pure-Python copy), _lzma and
# _bz2. 23.7 -> 16.1 MB; checked with --list, a live search on every adapter and --stdout --from-file
# (byte for byte the same output).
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
      StringStruct('FileDescription', 'Albion Rage capture helper'),
      StringStruct('FileVersion', '$version'),
      StringStruct('InternalName', 'ang-capture'),
      StringStruct('LegalCopyright', 'GPL-2.0-or-later'),
      StringStruct('OriginalFilename', 'ang-capture.exe'),
      StringStruct('ProductName', 'Albion Rage'),
      StringStruct('ProductVersion', '$version')])]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
"@ | Set-Content -Encoding utf8 .build\version.txt

$bin = '..\apps\recorder\resources\bin'
# the one-file helper of the versions up to 0.9.5
if (Test-Path "$bin\ang-capture.exe") { Remove-Item -Force "$bin\ang-capture.exe" }
.\.venv\Scripts\python -m PyInstaller --onedir --noupx --exclude-module tkinter --exclude-module _ssl --exclude-module ssl --exclude-module _hashlib --exclude-module unicodedata --exclude-module _decimal --exclude-module _lzma --exclude-module lzma --exclude-module _bz2 --exclude-module bz2 --name ang-capture --version-file "$($PSScriptRoot -replace '\\', '/')/.build/version.txt" --distpath $bin --workpath .build --specpath .build --noconfirm --log-level WARN record.py
if ($LASTEXITCODE -ne 0) { throw "PyInstaller falhou ($LASTEXITCODE)" }
Write-Host "OK: apps\recorder\resources\bin\ang-capture\ang-capture.exe"
