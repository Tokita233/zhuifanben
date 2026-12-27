<#
.SYNOPSIS
  追番本 一键发版检查、打包、校验与同步脚本。
.DESCRIPTION
  1. 检查全仓库版本号一致性与隐私/个人路径零残留；
  2. 运行全部单元测试（含陌生环境安装/升级/卸载模拟）；
  3. 发布仅含简体中文卫星包的精简原生宿主并核对 remove-files.nsh 完整覆盖；
  4. 运行隔离原生 WebView2 --verify 自检；
  5. 打包 NSIS 安装包（默认 LZMA 固实压缩 ~88 MB，支持 -Compressor zlib 快速打包）；
  6. 使用 7-Zip 解包逐文件校验 SHA-256，生成 SHA256SUMS.txt，并自动同步至下载文件夹与 release-kit\releases\。
#>
param(
  [ValidateSet('lzma', 'zlib')]
  [string]$Compressor = 'lzma',
  [switch]$SkipVerify,
  [switch]$SkipCopyDownloads
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$parentDir = Split-Path -Parent $repoRoot
$baseInstaller = Join-Path $repoRoot 'release-kit\base-installer\original300.exe'
$makensis = Join-Path $repoRoot 'release-kit\nsis\makensis.exe'
$sevenZip = if (Test-Path 'D:\Tools\7-zip\7z.exe') { 'D:\Tools\7-zip\7z.exe' } else { (Get-Command 7z -ErrorAction SilentlyContinue).Source }

function Find-Node {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $codexNode = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
  if (Test-Path $codexNode) { return $codexNode }
  throw '未找到 node.exe，请安装 Node.js 或将其加入 PATH。'
}

$node = Find-Node
$pkg = Get-Content -Raw -Encoding UTF8 (Join-Path $repoRoot 'app\package.json') | ConvertFrom-Json
$ver = $pkg.version
Write-Host "=== 追番本 v$ver 一键发版流水线 ($Compressor) ===" -ForegroundColor Cyan

# 1. Run full unit + stranger-PC + version/privacy audit tests
Write-Host "`n[1/6] 运行全部单元测试与公开发版体检..."
Push-Location $repoRoot
try {
  & $node --test app/electron/*.test.js
  if ($LASTEXITCODE -ne 0) { throw "单元测试失败 (exit $LASTEXITCODE)" }
} finally {
  Pop-Location
}

# 2. Extract base runtime & qBittorrent payload
Write-Host "`n[2/6] 准备基础运行时与便携版 qBittorrent..."
if (-not (Test-Path $baseInstaller)) { throw "缺少基础安装包: $baseInstaller" }
if (-not $sevenZip) { throw "缺少 7z.exe，请安装 7-Zip。" }
$origDir = Join-Path $parentDir 'original300'
$finalDir = Join-Path $parentDir 'final300'
if (Test-Path $origDir) { Remove-Item -Recurse -Force $origDir }
if (Test-Path $finalDir) { Remove-Item -Recurse -Force $finalDir }
& $sevenZip x $baseInstaller "-o$origDir" -y | Out-Null
if ($LASTEXITCODE -ne 0) { throw "7z 解包基础包失败" }
Get-ChildItem $origDir -Force | Where-Object { $_.Name -like '$*' } | Remove-Item -Recurse -Force

# 3. Publish slim self-contained host & verify remove-files.nsh covers every shipped file
Write-Host "`n[3/6] 发布精简版原生宿主 (zh-Hans)..."
& dotnet publish (Join-Path $repoRoot 'native\Lite.csproj') -c Release -o $finalDir
if ($LASTEXITCODE -ne 0) { throw "dotnet publish 失败" }
Copy-Item -Recurse -Force (Join-Path $origDir 'runtime') (Join-Path $finalDir 'runtime')
if (Test-Path (Join-Path $origDir 'licenses')) {
  Copy-Item -Recurse -Force (Join-Path $origDir 'licenses') (Join-Path $finalDir 'licenses')
}
Copy-Item -Force (Join-Path $repoRoot '使用说明.txt') (Join-Path $finalDir '使用说明.txt')

$nshPath = Join-Path $repoRoot 'installer\remove-files.nsh'
$nsiPath = Join-Path $repoRoot 'installer\installer-with-qb.nsi'
$nshLines = Get-Content $nshPath -Encoding UTF8
$delSet = @{}
foreach ($l in $nshLines) { if ($l -match '^Delete "\$INSTDIR\\(.+)"$') { $delSet[$Matches[1].ToLower()] = $true } }
$uncovered = @()
Get-ChildItem -Recurse -File $finalDir | ForEach-Object {
  $rel = $_.FullName.Substring($finalDir.Length + 1)
  if (-not $delSet.ContainsKey($rel.ToLower())) { $uncovered += $rel }
}
if ($uncovered.Count -gt 0) {
  throw "remove-files.nsh 漏掉了 $($uncovered.Count) 个文件，请补全后再打包：`n  $($uncovered -join "`n  ")"
}
Write-Host "  已核对 $((Get-ChildItem -Recurse -File $finalDir).Count) 个主程序文件，卸载清单 100% 覆盖。"

# 4. Run isolated native WebView2 --verify
if (-not $SkipVerify) {
  Write-Host "`n[4/6] 运行隔离原生 WebView2 --verify 自检..."
  $proc = Start-Process -FilePath (Join-Path $finalDir '追番本.exe') -ArgumentList '--verify' -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "原生 WebView2 --verify 失败 (exit $($proc.ExitCode))" }
  if (Test-Path (Join-Path $finalDir 'verify')) { Remove-Item -Recurse -Force (Join-Path $finalDir 'verify') }
  Write-Host "  原生 --verify 全绿通过。"
} else {
  Write-Host "`n[4/6] 已跳过 --verify (-SkipVerify)。"
}

# 5. Ensure UTF-8 BOM and compile NSIS installer
Write-Host "`n[5/6] 编译 NSIS 安装包 ($Compressor)..."
if (-not (Test-Path $makensis)) { throw "缺少 makensis.exe: $makensis" }
$utf8Bom = New-Object System.Text.UTF8Encoding($true)
foreach ($f in @($nsiPath, $nshPath)) {
  [IO.File]::WriteAllText($f, [IO.File]::ReadAllText($f, [Text.UTF8Encoding]::new($false)), $utf8Bom)
}
$buildScript = $nsiPath
$tmpNsi = $null
if ($Compressor -eq 'zlib') {
  $tmpNsi = Join-Path $repoRoot 'installer\_tmp_zlib.nsi'
  $rawNsi = [IO.File]::ReadAllText($nsiPath, [Text.UTF8Encoding]::new($false))
  $fastNsi = ($rawNsi -replace 'SetCompressor /SOLID lzma', 'SetCompressor /SOLID zlib') -replace 'SetCompressorDictSize \d+', '; fast solid zlib'
  [IO.File]::WriteAllText($tmpNsi, $fastNsi, $utf8Bom)
  $buildScript = $tmpNsi
}
try {
  Push-Location (Join-Path $repoRoot 'installer')
  & $makensis /V2 /INPUTCHARSET UTF8 (Split-Path -Leaf $buildScript)
  if ($LASTEXITCODE -ne 0) { throw "makensis 编译失败 (exit $LASTEXITCODE)" }
} finally {
  Pop-Location
  if ($tmpNsi -and (Test-Path $tmpNsi)) { Remove-Item -Force $tmpNsi }
}

$outName = "追番本-$ver-win-x64-安装-含qB.exe"
$builtExe = Join-Path $parentDir $outName
$exeItem = Get-Item $builtExe
$exeHash = (Get-FileHash $builtExe -Algorithm SHA256).Hash
Write-Host ("  产出: {0} ({1:N2} MB) | SHA-256: {2}" -f $outName, ($exeItem.Length / 1MB), $exeHash)

# 6. Byte-for-byte unpack verification + SHA256SUMS.txt + sync to Downloads & releases/
Write-Host "`n[6/6] 解包逐文件校验 SHA-256 并同步发布产物..."
$unpackDir = Join-Path $repoRoot 'release-kit\qa\_unpack_verify'
if (Test-Path $unpackDir) { Remove-Item -Recurse -Force $unpackDir }
& $sevenZip x $builtExe "-o$unpackDir" -y | Out-Null
if ($LASTEXITCODE -ne 0) { throw "7z 校验解包失败" }

$mainCnt = 0; $qbCnt = 0
Get-ChildItem -Recurse -File $finalDir | ForEach-Object {
  $rel = $_.FullName.Substring($finalDir.Length + 1)
  $dst = Join-Path $unpackDir $rel
  if (-not (Test-Path $dst)) { throw "安装包缺失主程序文件: $rel" }
  if ((Get-FileHash $_.FullName -Algorithm SHA256).Hash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) {
    throw "主程序文件校验不一致: $rel"
  }
  $mainCnt++
}
Get-ChildItem -Recurse -File (Join-Path $origDir 'qBittorrent') | ForEach-Object {
  $rel = $_.FullName.Substring((Join-Path $origDir 'qBittorrent').Length + 1)
  $dst = Join-Path (Join-Path $unpackDir 'qBittorrent') $rel
  if (-not (Test-Path $dst)) { throw "安装包缺失 qB 文件: $rel" }
  if ((Get-FileHash $_.FullName -Algorithm SHA256).Hash -ne (Get-FileHash $dst -Algorithm SHA256).Hash) {
    throw "qB 文件校验不一致: $rel"
  }
  $qbCnt++
}
Write-Host "  已逐字节核验 $mainCnt 个主程序文件 + $qbCnt 个 qB 文件，全部一致。"

$releasesDir = Join-Path $repoRoot 'release-kit\releases'
New-Item -ItemType Directory -Path $releasesDir -Force | Out-Null
$destList = @(
  (Join-Path $releasesDir $outName),
  (Join-Path $repoRoot $outName)
)
if (-not $SkipCopyDownloads) {
  $destList += (Join-Path $env:USERPROFILE "Downloads\$outName")
}
foreach ($dst in $destList) {
  Copy-Item -Force $builtExe $dst
  if ((Get-FileHash $dst -Algorithm SHA256).Hash -ne $exeHash) { throw "同步复制校验失败: $dst" }
}
$sumContent = "$exeHash  $outName`n"
[IO.File]::WriteAllText((Join-Path $releasesDir 'SHA256SUMS.txt'), $sumContent, [Text.UTF8Encoding]::new($false))

Remove-Item -Force $builtExe
Remove-Item -Recurse -Force $unpackDir
Remove-Item -Recurse -Force $finalDir
Remove-Item -Recurse -Force $origDir

Write-Host "`n=== 发版打包全部完成 ===" -ForegroundColor Green
Write-Host "版本: v$ver | 体积: $([math]::Round($exeItem.Length / 1MB, 2)) MB | SHA-256: $exeHash"
