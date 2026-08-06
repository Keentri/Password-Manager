; KEEN Windows installer (compiled with makensis on Linux/Windows)
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"

Name "KEEN"
OutFile "..\release\KEEN-Setup-1.1.0.exe"
InstallDir "$LOCALAPPDATA\Programs\KEEN"
InstallDirRegKey HKCU "Software\Keentri\KEEN" "InstallLocation"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "KEEN — Local Password Vault"

!define MUI_ABORTWARNING
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install KEEN" SecMain
  SetOutPath "$INSTDIR"
  File /r "..\release\win-unpacked\*.*"

  CreateDirectory "$SMPROGRAMS\KEEN"
  CreateShortCut "$SMPROGRAMS\KEEN\KEEN.lnk" "$INSTDIR\KEEN.exe"
  CreateShortCut "$DESKTOP\KEEN.lnk" "$INSTDIR\KEEN.exe"
  CreateShortCut "$SMPROGRAMS\KEEN\Uninstall KEEN.lnk" "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\Keentri\KEEN" "InstallLocation" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN" "DisplayName" "KEEN"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN" "DisplayIcon" "$INSTDIR\KEEN.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN" "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN" "Publisher" "Keentri"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN" "DisplayVersion" "1.1.0"
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\KEEN.lnk"
  Delete "$SMPROGRAMS\KEEN\KEEN.lnk"
  Delete "$SMPROGRAMS\KEEN\Uninstall KEEN.lnk"
  RMDir "$SMPROGRAMS\KEEN"

  RMDir /r "$INSTDIR"

  DeleteRegKey HKCU "Software\Keentri\KEEN"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\KEEN"
SectionEnd
