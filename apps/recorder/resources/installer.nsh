; Uninstalling removes the "open when the PC starts" entry the app writes (main.ts, applyOpenAtLogin).
; Not on an update: the old version is uninstalled first and the new one keeps opening at login.
; It also removes the update download (electron-updater's cache) and asks whether the recordings in the
; default folders (%LOCALAPPDATA%\Albion Rage\gravacoes since 0.9.9, Documents\Albion Rage before) go
; too; a silent uninstall keeps them. Only the app's own files go (day folders' captures, segments,
; parts and their queue entries): anything else the player put there stays, and so do the folders then.
; The login and settings (%APPDATA%\Albion Rage) stay, as before; the fights list's cache goes.

; The app's files in one recordings folder: in each day folder (YYYY-MM-DD) the capture journals,
; segments, session parts, their queue entries and temp files, and the 0.8.x sub-folder of unreadable
; files; then each folder only if it ended up empty (RMDir without /r). ID: unique labels per use.
!macro angRemoveRecordings BASE ID
  FindFirst $R0 $R1 "${BASE}\*"
  angScan_${ID}:
    StrCmp $R1 "" angDone_${ID}
    StrLen $R2 $R1
    StrCpy $R3 $R1 1 4
    StrCpy $R4 $R1 1 7
    ${if} $R2 == 10
    ${andIf} $R3 == "-"
    ${andIf} $R4 == "-"
    ${andIf} ${FileExists} "${BASE}\$R1\*.*"
      Delete "${BASE}\$R1\_arquivo-ilegivel\*.ndjson.gz*"
      RMDir "${BASE}\$R1\_arquivo-ilegivel"
      Delete "${BASE}\$R1\captura-*.pcap"
      Delete "${BASE}\$R1\captura-*.pcap.gz"
      Delete "${BASE}\$R1\*.ndjson.gz"
      Delete "${BASE}\$R1\*.ndjson.gz.upload.json"
      Delete "${BASE}\$R1\*.ndjson.gz.tmp"
      Delete "${BASE}\$R1\*.ndjson.gz.upload.json.tmp"
      RMDir "${BASE}\$R1"
    ${endIf}
    FindNext $R0 $R1
    Goto angScan_${ID}
  angDone_${ID}:
  FindClose $R0
  RMDir "${BASE}"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Albion Rage"
    RMDir /r "$LOCALAPPDATA\@angrecorder-updater"
    Delete "$APPDATA\Albion Rage\fights-cache.json"
    ${if} ${FileExists} "$LOCALAPPDATA\Albion Rage\gravacoes\*.*"
    ${orIf} ${FileExists} "$DOCUMENTS\Albion Rage\*.*"
      ${if} ${Cmd} `MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também as gravações deste PC (pasta padrão do app)?$\r$\n$\r$\nAlso delete this PC's recordings (the app's default folder)?" /SD IDNO IDYES`
        !insertmacro angRemoveRecordings "$LOCALAPPDATA\Albion Rage\gravacoes" local
        RMDir "$LOCALAPPDATA\Albion Rage"
        !insertmacro angRemoveRecordings "$DOCUMENTS\Albion Rage" docs
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
