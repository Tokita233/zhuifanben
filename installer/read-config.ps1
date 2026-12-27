param([string]$Out, [string]$DataDir = '')
$ErrorActionPreference='Stop'
$baseDir = if ($DataDir) { $DataDir } elseif ($env:ZFB_DATA_DIR) { $env:ZFB_DATA_DIR } else { Join-Path $env:LOCALAPPDATA 'ZhuifanbenLite' }
$file=Join-Path $baseDir 'todos.json'
$lines=@('[Settings]')
if(Test-Path -LiteralPath $file){
 $raw=Get-Content -LiteralPath $file -Raw -Encoding utf8
 if([string]::IsNullOrWhiteSpace($raw)){throw 'Invalid settings'}
 $data=$raw|ConvertFrom-Json
 if(!$data){throw 'Invalid settings'}
 foreach($key in 'root','player','qb'){
  $v=([string]$data.settings.downloads.$key).Trim()
  if(!$v){continue}
  if($v.Length -gt 1000 -or $v -match '[\x00-\x1f]'){throw 'Invalid setting'}
  $lines+="$key=$v"
 }
}
if(Get-Process qbittorrent -ErrorAction SilentlyContinue){$lines+='running=1'}
[IO.File]::WriteAllLines($Out,[string[]]$lines,[Text.Encoding]::Unicode)
