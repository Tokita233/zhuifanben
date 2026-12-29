Unicode true
XPStyle on
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 8
SetFont "Microsoft YaHei UI" 9

!include "MUI2.nsh"
!include "x64.nsh"
!include "LogicLib.nsh"
!include "nsDialogs.nsh"

!define APP_NAME "追番本"
!define APP_VERSION "3.2.2"
!define APP_EXE "追番本.exe"
!define UNINSTALL_EXE "卸载追番本.exe"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ZhuifanbenLite"
!define SRC_DIR "..\..\final300"
!define QB_DIR "..\..\original300\qBittorrent"
!define TOOLS_DIR "."
!define ICON_FILE "${SRC_DIR}\app\electron\assets\icon.ico"
!define OUT_FILE "..\..\追番本-3.2.2-win-x64-安装-含qB.exe"
!define WEBVIEW2_GUID "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define WEBVIEW2_URL "https://developer.microsoft.com/microsoft-edge/webview2/"

Name "${APP_NAME} ${APP_VERSION}"
Caption "${APP_NAME} ${APP_VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\追番本"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" "InstallLocation"
RequestExecutionLevel user
ShowInstDetails hide
ShowUninstDetails hide
BrandingText " "

VIProductVersion "3.2.2.0"
VIAddVersionKey "LegalCopyright" "风之语、有心"
VIAddVersionKey "ProductName" "${APP_NAME}"
VIAddVersionKey "FileDescription" "${APP_NAME} · Windows x64 安装程序（可选目录 · 初始配置 · 内置 qBittorrent）"
VIAddVersionKey "FileVersion" "${APP_VERSION}"
VIAddVersionKey "ProductVersion" "${APP_VERSION}"

!define MUI_ICON "${ICON_FILE}"
!define MUI_UNICON "${ICON_FILE}"
!define MUI_ABORTWARNING
!define MUI_BGCOLOR "FFFFFF"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "${TOOLS_DIR}\header.bmp"
!define MUI_HEADERIMAGE_UNBITMAP "${TOOLS_DIR}\header.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${TOOLS_DIR}\wizard.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${TOOLS_DIR}\wizard.bmp"
!define MUI_PAGE_HEADER_TEXT "${APP_NAME}"
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "安装完成"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "已成功安装并保存初始配置"
!define MUI_INSTFILESPAGE_ABORTHEADER_TEXT "安装已中止"
!define MUI_INSTFILESPAGE_ABORTHEADER_SUBTEXT "安装未能完成，请重试"

!define MUI_WELCOMEPAGE_TITLE "追番本"
!define MUI_WELCOMEPAGE_TITLE_3LINES
!define MUI_WELCOMEPAGE_TEXT "版本 ${APP_VERSION} · Windows x64$\r$\n$\r$\n本向导支持：$\r$\n· 自定义软件安装目录（如 D:\Apps\追番本）$\r$\n· 预配置番剧文件夹与默认播放器路径$\r$\n· 自动检测本机 qBittorrent，缺失时一键安装便携版 qB"

!define MUI_DIRECTORYPAGE_TEXT_TOP "请选择 ${APP_NAME} 的安装文件夹。你可以直接输入路径，或点击「浏览...」选择其他盘符和目录。"
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "安装目标文件夹"

!define MUI_FINISHPAGE_TITLE "安装完成"
!define MUI_FINISHPAGE_TEXT "${APP_NAME} 已安装到：$\r$\n$INSTDIR$\r$\n$\r$\n初始路径配置已写入软件数据目录。如安装了内置 qBittorrent，打开追番本时会自动检测并后台拉起。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即启动 ${APP_NAME}"

Var SetupDialog
Var hRootInput
Var hRootBrowse
Var hPlayerInput
Var hPlayerBrowse
Var hQbInput
Var hQbCheck
Var AnimeRoot
Var PlayerExe
Var PlayerNote
Var QbUrl
Var QbDetected
Var InstallQb

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
Page custom SetupPageCreate SetupPageLeave
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

; Strip leading/trailing whitespace and surrounding double quotes from a registry path
Function CleanRegPath
  Exch $0
  Push $1
  ; Trim leading spaces/quotes
  trim_left:
    StrCpy $1 $0 1
    ${If} $1 == " "
    ${OrIf} $1 == "$\t"
    ${OrIf} $1 == '"'
      StrCpy $0 $0 "" 1
      Goto trim_left
    ${EndIf}
  ; Trim trailing spaces/quotes
  trim_right:
    StrCpy $1 $0 1 -1
    ${If} $1 == " "
    ${OrIf} $1 == "$\t"
    ${OrIf} $1 == '"'
      StrCpy $0 $0 -1
      Goto trim_right
    ${EndIf}
  Pop $1
  Exch $0
FunctionEnd

; Check App Paths registry key (HKLM64 / HKLM32 / HKCU) for an exe name, return path or ""
Function TryAppPath
  Exch $0 ; exe name
  Push $1
  Push $2
  StrCpy $2 ""

  SetRegView 64
  ReadRegStr $1 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$0" ""
  ${If} $1 != ""
    Push $1
    Call CleanRegPath
    Pop $1
    ${If} ${FileExists} "$1"
      StrCpy $2 "$1"
      Goto done
    ${EndIf}
  ${EndIf}

  SetRegView 32
  ReadRegStr $1 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$0" ""
  ${If} $1 != ""
    Push $1
    Call CleanRegPath
    Pop $1
    ${If} ${FileExists} "$1"
      StrCpy $2 "$1"
      Goto done
    ${EndIf}
  ${EndIf}

  SetRegView 64
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\App Paths\$0" ""
  ${If} $1 != ""
    Push $1
    Call CleanRegPath
    Pop $1
    ${If} ${FileExists} "$1"
      StrCpy $2 "$1"
      Goto done
    ${EndIf}
  ${EndIf}

  done:
  SetRegView 64
  StrCpy $0 $2
  Pop $2
  Pop $1
  Exch $0
FunctionEnd

Function DetectPlayer
  StrCpy $PlayerExe ""
  StrCpy $PlayerNote ""

  ; 1. dandanplay (preferred: supports watch-progress sync)
  Push "dandanplay.exe"
  Call TryAppPath
  Pop $0
  ${If} $0 != ""
    StrCpy $PlayerExe "$0"
    StrCpy $PlayerNote "（已自动检测到弹弹play，支持进度同步）"
    Return
  ${EndIf}
  ${If} ${FileExists} "$PROGRAMFILES64\dandanplay\dandanplay.exe"
    StrCpy $PlayerExe "$PROGRAMFILES64\dandanplay\dandanplay.exe"
  ${ElseIf} ${FileExists} "$PROGRAMFILES\dandanplay\dandanplay.exe"
    StrCpy $PlayerExe "$PROGRAMFILES\dandanplay\dandanplay.exe"
  ${ElseIf} ${FileExists} "$LOCALAPPDATA\dandanplay\dandanplay.exe"
    StrCpy $PlayerExe "$LOCALAPPDATA\dandanplay\dandanplay.exe"
  ${ElseIf} ${FileExists} "$LOCALAPPDATA\Programs\dandanplay\dandanplay.exe"
    StrCpy $PlayerExe "$LOCALAPPDATA\Programs\dandanplay\dandanplay.exe"
  ${EndIf}
  ${If} $PlayerExe != ""
    StrCpy $PlayerNote "（已自动检测到弹弹play，支持进度同步）"
    Return
  ${EndIf}

  ; 2. PotPlayer
  Push "PotPlayerMini64.exe"
  Call TryAppPath
  Pop $0
  ${If} $0 == ""
    Push "PotPlayer64.exe"
    Call TryAppPath
    Pop $0
  ${EndIf}
  ${If} $0 == ""
    Push "PotPlayerMini.exe"
    Call TryAppPath
    Pop $0
  ${EndIf}
  ${If} $0 == ""
    Push "PotPlayer.exe"
    Call TryAppPath
    Pop $0
  ${EndIf}
  ${If} $0 == ""
    ${If} ${FileExists} "$PROGRAMFILES64\DAUM\PotPlayer\PotPlayerMini64.exe"
      StrCpy $0 "$PROGRAMFILES64\DAUM\PotPlayer\PotPlayerMini64.exe"
    ${ElseIf} ${FileExists} "$PROGRAMFILES\DAUM\PotPlayer\PotPlayerMini.exe"
      StrCpy $0 "$PROGRAMFILES\DAUM\PotPlayer\PotPlayerMini.exe"
    ${EndIf}
  ${EndIf}
  ${If} $0 != ""
    StrCpy $PlayerExe "$0"
    StrCpy $PlayerNote "（未检测到弹弹play，已改选 PotPlayer）"
    Return
  ${EndIf}

  ; 3. mpv
  Push "mpv.exe"
  Call TryAppPath
  Pop $0
  ${If} $0 == ""
    ${If} ${FileExists} "$PROGRAMFILES64\mpv\mpv.exe"
      StrCpy $0 "$PROGRAMFILES64\mpv\mpv.exe"
    ${EndIf}
  ${EndIf}
  ${If} $0 != ""
    StrCpy $PlayerExe "$0"
    StrCpy $PlayerNote "（未检测到弹弹play，已改选 mpv）"
    Return
  ${EndIf}

  ; 4. VLC
  Push "vlc.exe"
  Call TryAppPath
  Pop $0
  ${If} $0 == ""
    ${If} ${FileExists} "$PROGRAMFILES64\VideoLAN\VLC\vlc.exe"
      StrCpy $0 "$PROGRAMFILES64\VideoLAN\VLC\vlc.exe"
    ${ElseIf} ${FileExists} "$PROGRAMFILES\VideoLAN\VLC\vlc.exe"
      StrCpy $0 "$PROGRAMFILES\VideoLAN\VLC\vlc.exe"
    ${EndIf}
  ${EndIf}
  ${If} $0 != ""
    StrCpy $PlayerExe "$0"
    StrCpy $PlayerNote "（未检测到弹弹play，已改选 VLC）"
    Return
  ${EndIf}

  ; 5. MPC-HC / MPC-BE
  Push "mpc-hc64.exe"
  Call TryAppPath
  Pop $0
  ${If} $0 == ""
    Push "mpc-be64.exe"
    Call TryAppPath
    Pop $0
  ${EndIf}
  ${If} $0 == ""
    Push "mpc-hc.exe"
    Call TryAppPath
    Pop $0
  ${EndIf}
  ${If} $0 == ""
    ${If} ${FileExists} "$PROGRAMFILES64\MPC-HC\mpc-hc64.exe"
      StrCpy $0 "$PROGRAMFILES64\MPC-HC\mpc-hc64.exe"
    ${ElseIf} ${FileExists} "$PROGRAMFILES64\MPC-BE x64\mpc-be64.exe"
      StrCpy $0 "$PROGRAMFILES64\MPC-BE x64\mpc-be64.exe"
    ${EndIf}
  ${EndIf}
  ${If} $0 != ""
    StrCpy $PlayerExe "$0"
    StrCpy $PlayerNote "（未检测到弹弹play，已改选 MPC）"
    Return
  ${EndIf}

  ; 6. Fallback: Windows Media Player
  ${If} ${FileExists} "$PROGRAMFILES64\Windows Media Player\wmplayer.exe"
    StrCpy $PlayerExe "$PROGRAMFILES64\Windows Media Player\wmplayer.exe"
    StrCpy $PlayerNote "（未检测到弹弹play，已回退到系统播放器）"
    Return
  ${EndIf}

  StrCpy $PlayerNote "（未检测到播放器，可点「浏览...」手动选择）"
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP|MB_OK "此安装包需要 64 位 Windows 系统。"
    Abort
  ${EndIf}

  ; Smart default anime root: prefer fixed D:\ drive, else user's Videos\Anime
  System::Call 'kernel32::GetDriveType(t "D:\") i.r0'
  ${If} $0 == 3
    StrCpy $AnimeRoot "D:\Anime"
  ${Else}
    StrCpy $AnimeRoot "$PROFILE\Videos\Anime"
  ${EndIf}
  Call DetectPlayer
  StrCpy $QbUrl "http://127.0.0.1:8080"

  ; Detect existing qBittorrent on machine
  StrCpy $QbDetected "0"
  ${If} ${FileExists} "$PROGRAMFILES64\qBittorrent\qbittorrent.exe"
    StrCpy $QbDetected "1"
  ${ElseIf} ${FileExists} "$PROGRAMFILES\qBittorrent\qbittorrent.exe"
    StrCpy $QbDetected "1"
  ${ElseIf} ${FileExists} "$INSTDIR\qBittorrent\qbittorrent.exe"
    StrCpy $QbDetected "1"
  ${EndIf}
  ${If} $QbDetected == "0"
    SetRegView 64
    ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\qBittorrent" "DisplayName"
    ${If} $0 != ""
      StrCpy $QbDetected "1"
    ${Else}
      ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\qBittorrent" "DisplayName"
      ${If} $0 != ""
        StrCpy $QbDetected "1"
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ${If} $QbDetected == "1"
    StrCpy $InstallQb "0"
  ${Else}
    StrCpy $InstallQb "1"
  ${EndIf}

  InitPluginsDir
  File /oname=$PLUGINSDIR\read-config.ps1 "read-config.ps1"
  nsExec::ExecToStack '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\read-config.ps1" -Out "$PLUGINSDIR\saved.ini"'
  Pop $0
  Pop $1
  StrCmp $0 0 readok
    MessageBox MB_OK|MB_ICONSTOP "无法读取原有配置。为避免覆盖，安装已停止。" /SD IDOK
    Abort
  readok:
  ReadINIStr $0 "$PLUGINSDIR\saved.ini" "Settings" "root"
  StrCmp $0 "" +2
    StrCpy $AnimeRoot $0
  ReadINIStr $0 "$PLUGINSDIR\saved.ini" "Settings" "player"
  StrCmp $0 "" no_player
    StrCpy $PlayerExe $0
    StrCpy $PlayerNote "（沿用上次设置）"
    IfFileExists "$PlayerExe" no_player
    StrCpy $PlayerNote "（原路径暂不可用，请确认）"
  no_player:
  ReadINIStr $0 "$PLUGINSDIR\saved.ini" "Settings" "qb"
  StrCmp $0 "" check_running
    StrCpy $QbUrl $0
    StrCpy $InstallQb "0"
    StrCmp $QbDetected "1" check_running
    StrCpy $QbDetected "saved"
  check_running:
  ReadINIStr $0 "$PLUGINSDIR\saved.ini" "Settings" "running"
  StrCmp $0 "1" 0 done_read
    StrCpy $QbDetected "1"
    StrCpy $InstallQb "0"
  done_read:
  ; Check Microsoft Edge WebView2 Runtime
  Var /GLOBAL WV2Ver
  StrCpy $WV2Ver ""
  SetRegView 64
  ReadRegStr $WV2Ver HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_GUID}" "pv"
  ${If} $WV2Ver == ""
    ReadRegStr $WV2Ver HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_GUID}" "pv"
  ${EndIf}
  ${If} $WV2Ver == ""
    ReadRegStr $WV2Ver HKCU "Software\Microsoft\EdgeUpdate\Clients\${WEBVIEW2_GUID}" "pv"
  ${EndIf}
  ${If} $WV2Ver == ""
    MessageBox MB_ICONQUESTION|MB_YESNO "系统尚未检测到 Microsoft Edge WebView2 运行时。$\r$\n$\r$\n是否打开微软官方下载页？装好 WebView2 后请重新运行本安装包。" IDYES open_wv2 IDNO skip_wv2
    open_wv2:
      ExecShell "open" "${WEBVIEW2_URL}"
      Abort
    skip_wv2:
  ${EndIf}
FunctionEnd

Function OnBrowseAnimeRoot
  ${NSD_GetText} $hRootInput $0
  nsDialogs::SelectFolderDialog "请选择番剧下载/存放目录（请勿放在追番本安装目录内）" "$0"
  Pop $0
  ${If} $0 != "error"
  ${AndIf} $0 != ""
    ${NSD_SetText} $hRootInput "$0"
  ${EndIf}
FunctionEnd

Function OnBrowsePlayerExe
  ${NSD_GetText} $hPlayerInput $0
  Push $0
  Call CleanRegPath
  Pop $0
  ; Never pass a nonexistent filename to SelectFileDialog (avoids "file does not exist, create it?" prompt)
  ${IfNot} ${FileExists} "$0"
    StrCpy $0 ""
  ${EndIf}
  nsDialogs::SelectFileDialog open "$0" "可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*"
  Pop $0
  ${If} $0 != ""
    ${NSD_SetText} $hPlayerInput "$0"
  ${EndIf}
FunctionEnd

Function SetupPageCreate
  !insertmacro MUI_HEADER_TEXT "初始配置" "设置番剧文件夹、播放器与内置 qBittorrent 选项"

  nsDialogs::Create 1018
  Pop $SetupDialog
  ${If} $SetupDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0u 100% 11u "番剧下载/存放文件夹（请与软件安装目录分开）："
  Pop $0
  ${NSD_CreateText} 0 13u 242u 14u "$AnimeRoot"
  Pop $hRootInput
  ${NSD_CreateBrowseButton} 248u 12u 50u 16u "浏览..."
  Pop $hRootBrowse
  ${NSD_OnClick} $hRootBrowse OnBrowseAnimeRoot

  ${NSD_CreateLabel} 0 33u 100% 11u "默认播放器路径 $PlayerNote："
  Pop $0
  ${NSD_CreateText} 0 46u 242u 14u "$PlayerExe"
  Pop $hPlayerInput
  ${NSD_CreateBrowseButton} 248u 45u 50u 16u "浏览..."
  Pop $hPlayerBrowse
  ${NSD_OnClick} $hPlayerBrowse OnBrowsePlayerExe

  ${NSD_CreateLabel} 0 66u 100% 11u "qBittorrent Web UI 地址（默认本机，安装后可在设置中开启局域网 NAS）："
  Pop $0
  ${NSD_CreateText} 0 79u 242u 14u "$QbUrl"
  Pop $hQbInput

  ${NSD_CreateCheckbox} 0 100u 100% 13u "同时安装内置便携版 qBittorrent 5.3.1（装在程序目录\qBittorrent）"
  Pop $hQbCheck
  ${If} $InstallQb == "1"
    ${NSD_Check} $hQbCheck
  ${EndIf}

  ${If} $QbDetected == "1"
    ${NSD_CreateLabel} 0 115u 100% 24u "已检测到本机存在 qBittorrent，默认跳过重复安装。若勾选便携版，将自动预配免登录 Web UI、RSS 与上面的番剧目录。"
  ${Else}
    ${NSD_CreateLabel} 0 115u 100% 24u "若已配置 qBittorrent，无需重复安装。首次使用可勾选内置版，自动配置 Web UI 和 RSS 下载。"
  ${EndIf}
  Pop $0

  nsDialogs::Show
FunctionEnd

Function SetupPageLeave
  ${NSD_GetText} $hRootInput $AnimeRoot
  ${NSD_GetText} $hPlayerInput $PlayerExe
  ${NSD_GetText} $hQbInput $QbUrl
  ${NSD_GetState} $hQbCheck $0
  ${If} $0 == ${BST_CHECKED}
    StrCpy $InstallQb "1"
  ${Else}
    StrCpy $InstallQb "0"
  ${EndIf}

  ${If} $PlayerExe != ""
    StrCpy $0 $PlayerExe 4 -4
    ${If} $0 != ".exe"
    ${AndIf} $0 != ".EXE"
      MessageBox MB_ICONEXCLAMATION|MB_OK "默认播放器需要选择 .exe 文件。"
      Abort
    ${EndIf}
  ${EndIf}

  ; Warn if user accidentally put anime folder inside $INSTDIR (exact match or subfolder boundary)
  ${If} $AnimeRoot != ""
    StrLen $1 $INSTDIR
    StrCpy $2 $AnimeRoot $1
    ${If} $2 == $INSTDIR
      StrCpy $3 $AnimeRoot 1 $1
      ${If} $3 == ""
      ${OrIf} $3 == "\"
      ${OrIf} $3 == "/"
        MessageBox MB_ICONEXCLAMATION|MB_YESNO "注意：番剧目录位于软件安装目录内！$\r$\n$\r$\n以后卸载或重装追番本时，软件目录可能会被清空，导致视频丢失。建议改到独立文件夹（如 D:\Anime）。$\r$\n$\r$\n仍要继续吗？" IDYES keep_path
        Abort
        keep_path:
      ${EndIf}
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Main"
  ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
    DetailPrint "正在关闭运行中的追番本..."
    nsExec::ExecToLog '"$INSTDIR\${APP_EXE}" --quit'
    Pop $0
    StrCpy $0 0
    wait_app_exit:
      ClearErrors
      FileOpen $1 "$INSTDIR\${APP_EXE}" a
      ${IfNot} ${Errors}
        FileClose $1
        ${If} ${FileExists} "$INSTDIR\runtime\node.exe"
          ClearErrors
          FileOpen $1 "$INSTDIR\runtime\node.exe" a
          ${IfNot} ${Errors}
            FileClose $1
            Goto wait_app_done
          ${EndIf}
        ${Else}
          Goto wait_app_done
        ${EndIf}
      ${EndIf}
      IntOp $0 $0 + 1
      ${If} $0 <= 10
        Sleep 300
        Goto wait_app_exit
      ${EndIf}
    wait_app_done:
    ClearErrors
  ${EndIf}

  DetailPrint "正在准备安装目录..."
  SetOutPath "$INSTDIR"
  ClearErrors
  DetailPrint "正在写入追番本程序文件..."
  File /r "${SRC_DIR}\*.*"
  ${If} ${Errors}
    MessageBox MB_ICONSTOP|MB_OK "无法完整写入安装目录：$\r$\n$INSTDIR$\r$\n$\r$\n请确认该目录可写，且当前未运行 ${APP_NAME}。"
    Abort
  ${EndIf}

  ${If} $InstallQb == "1"
    DetailPrint "正在安装内置便携版 qBittorrent 5.3.1..."
    ${If} ${FileExists} "$INSTDIR\qBittorrent\qbittorrent.exe"
      ClearErrors
      FileOpen $1 "$INSTDIR\qBittorrent\qbittorrent.exe" a
      ${If} ${Errors}
        MessageBox MB_ICONSTOP|MB_OK "检测到内置 qBittorrent 正在运行，无法覆盖安装。$\r$\n$\r$\n请先退出托盘里的 qBittorrent，或在上一页取消勾选「同时安装内置便携版 qBittorrent」后继续升级。"
        Abort
      ${Else}
        FileClose $1
      ${EndIf}
    ${EndIf}
    SetOutPath "$INSTDIR\qBittorrent"
    File /r "${QB_DIR}\*.*"
    CreateShortcut "$SMPROGRAMS\qBittorrent（追番本内置）.lnk" "$INSTDIR\qBittorrent\qbittorrent.exe" "" "$INSTDIR\qBittorrent\qbittorrent.exe" 0
  ${EndIf}

  DetailPrint "正在保存初始配置..."
  InitPluginsDir
  File /oname=$PLUGINSDIR\save-config.ps1 "${TOOLS_DIR}\save-config.ps1"
  System::Call 'Kernel32::SetEnvironmentVariable(t "ZFB_CFG_ROOT", t "$AnimeRoot")'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ZFB_CFG_PLAYER", t "$PlayerExe")'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ZFB_CFG_QB", t "$QbUrl")'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ZFB_INSTALL_QB", t "$InstallQb")'
  System::Call 'Kernel32::SetEnvironmentVariable(t "ZFB_INSTDIR", t "$INSTDIR")'
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\save-config.ps1"'
  Pop $0

  StrCmp $0 0 +2
    Abort "保存配置失败，请检查数据目录权限。"
  DetailPrint "正在创建卸载程序与快捷方式..."
  WriteUninstaller "$INSTDIR\${UNINSTALL_EXE}"
  CreateShortcut "$SMPROGRAMS\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\app\electron\assets\icon.ico" 0
  CreateShortcut "$DESKTOP\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\app\electron\assets\icon.ico" 0

  DetailPrint "正在写入系统注册信息..."
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\app\electron\assets\icon.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALL_EXE}"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\${UNINSTALL_EXE}" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ZhuifanbenLite"
  ${If} $1 == '"$INSTDIR\追番本轻量版.exe" --silent'
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ZhuifanbenLite" '"$INSTDIR\追番本.exe" --silent'
  ${EndIf}
  Delete "$SMPROGRAMS\追番本轻量版.lnk"
  Delete "$DESKTOP\追番本轻量版.lnk"
  Delete "$INSTDIR\追番本轻量版.exe"
  Delete "$INSTDIR\追番本轻量版.dll"
  Delete "$INSTDIR\追番本轻量版.deps.json"
  Delete "$INSTDIR\追番本轻量版.runtimeconfig.json"
  Delete "$INSTDIR\卸载追番本轻量版.exe"
  DetailPrint "安装完成。"
SectionEnd

Section "Uninstall"
  ${If} ${FileExists} "$INSTDIR\${APP_EXE}"
    DetailPrint "正在关闭运行中的追番本..."
    nsExec::ExecToLog '"$INSTDIR\${APP_EXE}" --quit'
    Pop $0
    StrCpy $0 0
    un_wait_app_exit:
      ClearErrors
      FileOpen $1 "$INSTDIR\${APP_EXE}" a
      ${IfNot} ${Errors}
        FileClose $1
        ${If} ${FileExists} "$INSTDIR\runtime\node.exe"
          ClearErrors
          FileOpen $1 "$INSTDIR\runtime\node.exe" a
          ${IfNot} ${Errors}
            FileClose $1
            Goto un_wait_app_done
          ${EndIf}
        ${Else}
          Goto un_wait_app_done
        ${EndIf}
      ${EndIf}
      IntOp $0 $0 + 1
      ${If} $0 <= 10
        Sleep 300
        Goto un_wait_app_exit
      ${EndIf}
    un_wait_app_done:
    ClearErrors
  ${EndIf}
  ReadRegStr $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ZhuifanbenLite"
  ${If} $1 == '"$INSTDIR\追番本.exe" --silent'
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "ZhuifanbenLite"
  ${EndIf}
  Delete "$SMPROGRAMS\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\qBittorrent（追番本内置）.lnk"
  Delete "$DESKTOP\${APP_NAME}.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  !include "remove-files.nsh"
  Delete "$INSTDIR\${UNINSTALL_EXE}"
  RMDir "$INSTDIR"
SectionEnd


