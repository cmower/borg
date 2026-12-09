Unicode true
!include MUI2.nsh
!include nsDialogs.nsh
!include LogicLib.nsh
!include FileFunc.nsh
!include x64.nsh
!include WordFunc.nsh

!ifndef REGKEY
!define REGKEY "Software\Borg"
!endif
!ifndef SHORTCUT_NAME
!define SHORTCUT_NAME "Borg"
!endif
Name "Assimilate — ${SHORTCUT_NAME} Setup"
OutFile "${OUTPUT}"
!ifdef DESKTOP_APP
InstallDir "$LOCALAPPDATA\Programs\Borg Desktop"
!else
InstallDir "$LOCALAPPDATA\Programs\Borg"
!endif
InstallDirRegKey HKCU "${REGKEY}" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "Borg · browser org"
Icon "${PAYLOAD}\borg.ico"
UninstallIcon "${PAYLOAD}\borg.ico"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "Assimilate — ${SHORTCUT_NAME} Setup"
VIAddVersionKey /LANG=1033 "FileDescription" "Borg installer"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "Borg contributors"
Var DataDir
Var DesktopIcon
Var FolderInput
Var DesktopCheck
Var Dialog
Var InstalledVersion
Var VersionMessage

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Welcome aborg!"
!define MUI_WELCOMEPAGE_TEXT "Assimilate installs Borg for your Windows account.$\r$\n$\r$\nChoose where your notes will live and whether to add a desktop shortcut. Everything needed to run Borg is included.$\r$\n$\r$\nSave any open Borg edits before continuing. Upgrades restart the app. Your notes are kept when Borg is uninstalled."
!insertmacro MUI_PAGE_WELCOME
Page custom Preferences PreferencesLeave
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Borg.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open ${SHORTCUT_NAME}"
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Borg will be removed from this account. Your document folder and saved preferences will be kept. Save your edits before continuing."
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "This installer requires 64-bit Windows."
    Abort
  ${EndIf}
  SetShellVarContext current
  ReadRegStr $InstalledVersion HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "DisplayVersion"
  StrCpy $VersionMessage "Install Borg ${VERSION}"
  ${If} $InstalledVersion != ""
    ${VersionCompare} "$InstalledVersion" "${VERSION}" $0
    ${If} $0 == 1
      MessageBox MB_ICONSTOP "Borg $InstalledVersion is already installed. This installer contains the older version ${VERSION}. Download the latest Assimilate installer to keep your files compatible." /SD IDOK
      SetErrorLevel 2
      Abort
    ${EndIf}
    ${If} $0 == 0
      StrCpy $VersionMessage "Reinstall Borg ${VERSION}"
    ${Else}
      StrCpy $VersionMessage "Update Borg $InstalledVersion to ${VERSION}"
    ${EndIf}
  ${EndIf}
  ReadRegStr $DataDir HKCU "${REGKEY}" "DataDir"
  ${If} $DataDir == ""
    StrCpy $DataDir "$PROFILE\borg"
  ${EndIf}
  ReadRegStr $DesktopIcon HKCU "${REGKEY}" "DesktopIcon"
  ${If} $DesktopIcon == ""
    StrCpy $DesktopIcon ${BST_CHECKED}
  ${EndIf}
  ${GetParameters} $0
  ${GetOptions} $0 "/DATADIR=" $1
  ${If} $1 != ""
    StrCpy $DataDir $1
  ${EndIf}
  ClearErrors
  ${GetOptions} $0 "/NODESKTOP" $1
  ${IfNot} ${Errors}
    StrCpy $DesktopIcon ${BST_UNCHECKED}
  ${EndIf}
FunctionEnd

Function Preferences
  !insertmacro MUI_HEADER_TEXT "$VersionMessage" "Your document folder and existing notes are preserved."
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 22u "Document folder (notes, images, history and Trash):"
  Pop $0
  ${NSD_CreateDirRequest} 0 25u 78% 13u "$DataDir"
  Pop $FolderInput
  ${NSD_CreateBrowseButton} 80% 24u 20% 15u "Browse…"
  Pop $0
  ${NSD_OnClick} $0 BrowseFolder
  ${NSD_CreateLabel} 0 47u 100% 28u "The default is your home folder's borg directory. An existing Borg library can be selected; its documents are preserved."
  Pop $0
  ${NSD_CreateCheckbox} 0 84u 100% 16u "Create a ${SHORTCUT_NAME} desktop shortcut"
  Pop $DesktopCheck
  ${NSD_SetState} $DesktopCheck $DesktopIcon
  ${NSD_CreateLabel} 0 110u 100% 28u "${SHORTCUT_NAME} and Stop ${SHORTCUT_NAME} will also be available from the Start menu. App files are installed separately in your local Programs folder."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function BrowseFolder
  Pop $0
  ${NSD_GetText} $FolderInput $DataDir
  nsDialogs::SelectFolderDialog "Where should Borg keep your documents?" "$DataDir"
  Pop $0
  ${If} $0 != error
    ${NSD_SetText} $FolderInput $0
  ${EndIf}
FunctionEnd

Function PreferencesLeave
  ${NSD_GetText} $FolderInput $DataDir
  ${NSD_GetState} $DesktopCheck $DesktopIcon
  ${If} $DataDir == ""
    MessageBox MB_ICONEXCLAMATION "Please choose a document folder."
    Abort
  ${EndIf}
FunctionEnd

Section "Borg"
  ; Validate with the bundled runtime before touching an existing installation.
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\check"
  File /oname=node.exe "${PAYLOAD}\runtime\node.exe"
  File /oname=validate.mjs "${VALIDATOR}"
  nsExec::ExecToStack '"$PLUGINSDIR\check\node.exe" "$PLUGINSDIR\check\validate.mjs" "$DataDir\." "$INSTDIR\."'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "Cannot use this document folder:$\r$\n$1"
    SetErrorLevel 1
    Abort
  ${EndIf}
  IfFileExists "$INSTDIR\runtime\node.exe" 0 install
  nsExec::ExecToStack '"$INSTDIR\runtime\node.exe" "$INSTDIR\launcher.mjs" --stop'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "Borg could not stop for the upgrade. Save your edits and try again.$\r$\n$1"
    SetErrorLevel 1
    Abort
  ${EndIf}
  install:
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*"
  nsExec::ExecToStack '"$INSTDIR\runtime\node.exe" "$INSTDIR\launcher.mjs" --configure "$DataDir\."'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "Borg could not save your preferences:$\r$\n$1"
    SetErrorLevel 1
    Abort
  ${EndIf}
  WriteRegStr HKCU "${REGKEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DataDir" "$DataDir"
  WriteRegStr HKCU "${REGKEY}" "DesktopIcon" "$DesktopIcon"
  CreateDirectory "$SMPROGRAMS\${SHORTCUT_NAME}"
  CreateShortcut "$SMPROGRAMS\${SHORTCUT_NAME}\${SHORTCUT_NAME}.lnk" "$INSTDIR\Borg.exe" "" "$INSTDIR\borg.ico"
  CreateShortcut "$SMPROGRAMS\${SHORTCUT_NAME}\Stop ${SHORTCUT_NAME}.lnk" "$INSTDIR\Borg.exe" "--stop" "$INSTDIR\borg.ico"
  ${If} $DesktopIcon == ${BST_CHECKED}
    CreateShortcut "$DESKTOP\${SHORTCUT_NAME}.lnk" "$INSTDIR\Borg.exe" "" "$INSTDIR\borg.ico"
  ${Else}
    Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${REGKEY}\Uninstall" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "DisplayName" "${SHORTCUT_NAME}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "DisplayIcon" "$INSTDIR\borg.ico"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  nsExec::ExecToStack '"$INSTDIR\runtime\node.exe" "$INSTDIR\launcher.mjs" --stop'
  Pop $0
  Pop $1
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "Borg could not stop. Save your edits and try again.$\r$\n$1"
    Abort
  ${EndIf}
  ; Only remove known application files. Never recursively remove the install root.
  !include "${REMOVE_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$DESKTOP\${SHORTCUT_NAME}.lnk"
  Delete "$SMPROGRAMS\${SHORTCUT_NAME}\${SHORTCUT_NAME}.lnk"
  Delete "$SMPROGRAMS\${SHORTCUT_NAME}\Stop ${SHORTCUT_NAME}.lnk"
  RMDir "$SMPROGRAMS\${SHORTCUT_NAME}"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${SHORTCUT_NAME}"
  DeleteRegValue HKCU "${REGKEY}" "InstallDir"
SectionEnd
