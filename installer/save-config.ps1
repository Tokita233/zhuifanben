$ErrorActionPreference = 'Stop'

# 1. Merge downloads settings into %LOCALAPPDATA%\ZhuifanbenLite\todos.json
$dir = Join-Path $env:LOCALAPPDATA 'ZhuifanbenLite'
if (-not (Test-Path -LiteralPath $dir)) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
}
$file = Join-Path $dir 'todos.json'
if (Test-Path -LiteralPath $file) {
  $raw = Get-Content -LiteralPath $file -Raw -Encoding UTF8
  $data = $raw | ConvertFrom-Json
} else {
  $data = [pscustomobject]@{
    tasks = @()
    settings = [pscustomobject]@{
      theme = 'light'
      tzConvert = $true
      dailySummary = $false
      summaryTime = '09:00'
    }
  }
}
if (-not $data.settings) {
  $data | Add-Member -NotePropertyName settings -NotePropertyValue ([pscustomobject]@{}) -Force
}

$defaultRoot = if (Test-Path 'D:\') { 'D:\Anime' } else { Join-Path $env:USERPROFILE 'Videos\Anime' }
$root = if ($env:ZFB_CFG_ROOT -and $env:ZFB_CFG_ROOT.Trim()) { $env:ZFB_CFG_ROOT.Trim() } else { $defaultRoot }
$player = if ($env:ZFB_CFG_PLAYER -and $env:ZFB_CFG_PLAYER.Trim()) { $env:ZFB_CFG_PLAYER.Trim() } else { 'C:\Program Files\dandanplay\dandanplay.exe' }
$qb = if ($env:ZFB_CFG_QB -and $env:ZFB_CFG_QB.Trim()) { $env:ZFB_CFG_QB.Trim() } else { 'http://127.0.0.1:8080' }
if ($qb -notmatch '://') { $qb = 'http://' + $qb }

$dl = [pscustomobject]@{
  root = $root
  player = $player
  qb = $qb
}
$old=$data.settings.downloads
if($old.root -cne $root -or $old.player -cne $player -or $old.qb -cne $qb){
  if(!$old){$data.settings | Add-Member -NotePropertyName downloads -NotePropertyValue $dl -Force}
  else{foreach($k in 'root','player','qb'){$old|Add-Member -NotePropertyName $k -NotePropertyValue $dl.$k -Force}}
  $json=$data | ConvertTo-Json -Depth 64
  $tmp=$file+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
  [IO.File]::WriteAllText($tmp,$json,[Text.UTF8Encoding]::new($false))
  if([IO.File]::Exists($file)){[IO.File]::Replace($tmp,$file,$file+'.before-install.bak')}
  else{[IO.File]::Move($tmp,$file)}
}
# Ensure anime download directory exists
if ($root -and -not (Test-Path -LiteralPath $root)) {
  try { New-Item -ItemType Directory -Force -Path $root | Out-Null } catch {}
}

# Detect Windows system proxy (HTTP or SOCKS5) with env fallback
function Get-SystemProxy {
  try {
    $inet = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
    if ($inet -and $inet.ProxyEnable -eq 1 -and $inet.ProxyServer) {
      $srv = ([string]$inet.ProxyServer).Trim()
      $type = 'HTTP'
      if ($srv -match '(?:^|;)https?=([^;]+)') {
        $srv = $Matches[1].Trim()
      } elseif ($srv -match '(?:^|;)socks=([^;]+)') {
        $srv = $Matches[1].Trim()
        $type = 'SOCKS5'
      }
      if ($srv -match '^(socks5h?|socks4|https?)://') {
        if ($Matches[1] -like 'socks*') { $type = 'SOCKS5' }
        $srv = $srv -replace '^(socks5h?|socks4|https?)://', ''
      }
      $srv = $srv.TrimEnd('/')
      if ($srv -match '^([^:;\s]+):(\d+)$') {
        $port = [int]$Matches[2]
        if ($port -gt 0 -and $port -le 65535) {
          return [pscustomobject]@{ Type = $type; Host = $Matches[1]; Port = $port }
        }
      }
    }
  } catch {}
  foreach ($envVal in @($env:HTTPS_PROXY, $env:HTTP_PROXY, $env:ALL_PROXY)) {
    if (-not $envVal) { continue }
    $raw = $envVal.Trim()
    $type = if ($raw -match '^socks') { 'SOCKS5' } else { 'HTTP' }
    $stripped = ($raw -replace '^[a-z0-9]+://', '').TrimEnd('/')
    if ($stripped -match '^([^:/\s]+):(\d+)$') {
      $port = [int]$Matches[2]
      if ($port -gt 0 -and $port -le 65535) {
        return [pscustomobject]@{ Type = $type; Host = $Matches[1]; Port = $port }
      }
    }
  }
  return $null
}

# 2. If built-in portable qBittorrent was installed, write/update qBittorrent.ini (native 5.x format)
if ($env:ZFB_INSTALL_QB -eq '1' -and $env:ZFB_INSTDIR) {
  $qbCfgDir = Join-Path $env:ZFB_INSTDIR 'qBittorrent\profile\qBittorrent\config'
  if (-not (Test-Path -LiteralPath $qbCfgDir)) {
    New-Item -ItemType Directory -Force -Path $qbCfgDir | Out-Null
  }
  $qbIni = Join-Path $qbCfgDir 'qBittorrent.ini'
  $savePathQt = ($root -replace '\\', '/').TrimEnd('/')
  $qbPort = 8080
  try {
    $u = [Uri]$qb
    if ($u.Port -gt 0) { $qbPort = $u.Port }
  } catch {}

  $sysProxy = Get-SystemProxy
  if ($sysProxy) {
    $proxyBlock = @"
[Network]
Proxy\HostnameLookupEnabled=true
Proxy\IP=$($sysProxy.Host)
Proxy\Port=$($sysProxy.Port)
Proxy\Profiles\BitTorrent=false
Proxy\Profiles\Misc=true
Proxy\Profiles\RSS=true
Proxy\Type=$($sysProxy.Type)
"@
  } else {
    $proxyBlock = @"
[Network]
Proxy\Profiles\BitTorrent=false
Proxy\Profiles\Misc=true
Proxy\Profiles\RSS=true
Proxy\Type=None
"@
  }

  if (-not (Test-Path -LiteralPath $qbIni)) {
    $nodeExe = Join-Path $env:ZFB_INSTDIR 'runtime\node.exe'
    $hashLine = ''
    if (Test-Path -LiteralPath $nodeExe) {
      $pbHash = & $nodeExe -e "const c=require('node:crypto'),s=c.randomBytes(16),p=c.randomBytes(18).toString('hex'),k=c.pbkdf2Sync(p,s,100000,64,'sha512');process.stdout.write('@ByteArray('+s.toString('base64')+':'+k.toString('base64')+')')"
      if ($pbHash) { $hashLine = "Password_PBKDF2=$pbHash" }
    }
    $iniContent = @"
[BitTorrent]
Session\DefaultSavePath=$savePathQt
Session\TempPathEnabled=false

[GUI]
StartUpWindowState=Minimized

[LegalNotice]
Accepted=true

[Meta]
MigrationVersion=12

$proxyBlock

[Preferences]
Advanced\updateCheck=false
General\Locale=zh_CN
General\SystrayEnabled=true
General\CloseToTray=true
General\MinimizeToTray=true

[RSS]
AutoDownloader\EnableProcessing=true
Session\EnableProcessing=true

[WebUI]
Address=127.0.0.1
CSRFProtection=false
Enabled=true
HostHeaderValidation=false
LocalHostAuth=false
Port=$qbPort
ServerDomains=*
UseUPnP=false
Username=admin
$hashLine
"@
    [System.IO.File]::WriteAllText($qbIni, $iniContent, [System.Text.UTF8Encoding]::new($false))
  } else {
    # Upgrade path: fill missing [Network] proxy and disable default update checks without touching torrents/RSS
    $existing = Get-Content -LiteralPath $qbIni -Raw -Encoding UTF8
    $updated = $existing
    if ($sysProxy) {
      if ($updated -notmatch '\[Network\]') {
        $updated = $updated.TrimEnd() + "`r`n`r`n" + $proxyBlock + "`r`n"
      } elseif ($updated -match '(?m)^Proxy\\Type=None\s*$') {
        $updated = [regex]::Replace($updated, '(?s)\[Network\].*?(?=\r?\n\[|\z)', $proxyBlock.TrimEnd())
      }
    }
    if ($updated -notmatch '(?m)^Advanced\\updateCheck=') {
      if ($updated -match '(?m)^\[Preferences\][ \t]*\r?$') {
        $nl = if ($updated -match '\r\n') { "`r`n" } else { "`n" }
        $updated = ([regex]'(?m)^\[Preferences\][ \t]*(?=\r?\n|\z)').Replace($updated, "[Preferences]${nl}Advanced\updateCheck=false", 1)
      } else {
        $updated = $updated.TrimEnd() + "`r`n`r`n[Preferences]`r`nAdvanced\updateCheck=false`r`n"
      }
    }
    if ($updated -cne $existing) {
      [System.IO.File]::WriteAllText($qbIni, $updated, [System.Text.UTF8Encoding]::new($false))
    }
  }
}
