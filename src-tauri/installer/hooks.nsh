; Tauri NSIS installer hooks. WebView2 is not bundled (Req 19.2); if it is
; missing, tell the user it is required (Req 20.6).
; The WebView2 Runtime registers its version ("pv") under this EdgeUpdate client GUID.

!macro NSIS_HOOK_PREINSTALL
  Var /GLOBAL WV2Version
  StrCpy $WV2Version ""
  ReadRegStr $WV2Version HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $WV2Version == ""
    ReadRegStr $WV2Version HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $WV2Version == ""
  ${OrIf} $WV2Version == "0.0.0.0"
    MessageBox MB_OK|MB_ICONEXCLAMATION "Stratum Studio Lite requires the Microsoft Edge WebView2 Runtime, which was not found on this PC.$\r$\n$\r$\nInstall it from https://developer.microsoft.com/microsoft-edge/webview2/ (it is preinstalled on Windows 11 and most updated Windows 10 systems), then run this installer again."
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
!macroend

!macro NSIS_HOOK_PREUNINSTALL
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
!macroend
