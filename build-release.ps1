# 从官方 3.0.0 安装包复用原有的 Node、许可证和可选 qB 文件。
param(
  [Parameter(Mandatory)][string]$OriginalInstaller,
  [string]$SevenZip='7z.exe',
  [string]$Makensis='makensis.exe'
)
$ErrorActionPreference='Stop'
if((Get-FileHash -LiteralPath $OriginalInstaller).Hash -ne '98744785A76C1709E813D5706BE1074089F64855AA0E24D3F530F4A56939D500'){throw '请选择未修改的 GitHub v3.0.0 原安装包。'}
$work=Split-Path $PSScriptRoot
$src=Join-Path $work 'original300'
$out=Join-Path $work 'final300'
if((Test-Path $src) -or (Test-Path $out)){throw '请使用干净的构建目录。'}
& $SevenZip x $OriginalInstaller "-o$src" runtime licenses qBittorrent
if($LASTEXITCODE){throw '解包失败'}
dotnet publish "$PSScriptRoot\native\Lite.csproj" -c Release -o $out
if($LASTEXITCODE){throw '构建失败'}
Copy-Item -LiteralPath "$src\runtime","$src\licenses" -Destination $out -Recurse
& $Makensis /V2 /INPUTCHARSET UTF8 "$PSScriptRoot\installer\installer-with-qb.nsi"
if($LASTEXITCODE){throw '安装包生成失败'}
