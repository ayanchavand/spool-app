; ==============================================================================
; Reference Vault - NSIS In-Place Upgrade & Updater Hooks
; ==============================================================================

!macro customInit
  ; Gracefully close/terminate any currently active SPOOL / Reference Vault instances
  ; and background sidecar processes (server, ffmpeg, ffprobe) before file extraction
  DetailPrint "Closing active SPOOL instances to perform in-place update..."
  nsExec::Exec 'cmd.exe /c taskkill /F /IM SPOOL.exe /T >nul 2>&1'
  nsExec::Exec 'cmd.exe /c taskkill /F /IM ReferenceVault.exe /T >nul 2>&1'
  nsExec::Exec 'cmd.exe /c taskkill /F /IM reference-vault-desktop.exe /T >nul 2>&1'
  nsExec::Exec 'cmd.exe /c taskkill /F /IM server.exe /T >nul 2>&1'
  nsExec::Exec 'cmd.exe /c taskkill /F /IM ffmpeg.exe /T >nul 2>&1'
  nsExec::Exec 'cmd.exe /c taskkill /F /IM ffprobe.exe /T >nul 2>&1'
  Sleep 600
!macroend

!macro customInstall
  DetailPrint "Preparing in-place update for SPOOL..."
  ; Clean up stale temporary or legacy binary files
  Delete "$INSTDIR\server.exe.old"
  Delete "$INSTDIR\SPOOL.exe.old"
  Delete "$INSTDIR\reference-vault-desktop.exe.old"
  Delete "$INSTDIR\resources\bin\server.exe.old"
!macroend

!macro customInstallFiles
  DetailPrint "SPOOL files and sidecars updated successfully."
!macroend
