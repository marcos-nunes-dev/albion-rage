; Uninstalling removes the "open when the PC starts" entry the app writes (main.ts, applyOpenAtLogin).
; Not on an update: the old version is uninstalled first and the new one keeps opening at login.
; It also removes the update download (electron-updater's cache) and asks whether the recordings in the
; default folder (Documents\Albion Rage) go too; a silent uninstall keeps them. The login and settings
; (%APPDATA%\Albion Rage) stay, as before.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Albion Rage"
    RMDir /r "$LOCALAPPDATA\@angrecorder-updater"
    ${if} ${FileExists} "$DOCUMENTS\Albion Rage\*.*"
      ${if} ${Cmd} `MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também as gravações deste PC ($DOCUMENTS\Albion Rage)?$\r$\n$\r$\nAlso delete this PC's recordings ($DOCUMENTS\Albion Rage)?" /SD IDNO IDYES`
        RMDir /r "$DOCUMENTS\Albion Rage"
      ${endIf}
    ${endIf}
  ${endIf}
!macroend
