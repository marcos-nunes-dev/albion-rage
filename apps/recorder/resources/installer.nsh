; Uninstalling removes the "open when the PC starts" entry the app writes (main.ts, applyOpenAtLogin).
; Not on an update: the old version is uninstalled first and the new one keeps opening at login.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Albion Rage"
  ${endIf}
!macroend
