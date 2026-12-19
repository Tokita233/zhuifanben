$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$homeDir=$env:TODO_PLAYER_DIR
$libraryPrefix=$env:TODO_LIBRARY_ROOT.TrimEnd([char]92,[char]47)+[IO.Path]::DirectorySeparatorChar
Add-Type -Path "$homeDir\LiteDB.dll"
$db=[LiteDB.LiteDatabase]::new("Filename=$homeDir\Cache\dandanplay.litedb;ReadOnly=true")
try {
  $items=foreach($item in $db.GetCollection('recentplays').FindAll()){
    $file=$item['FilePath'].AsString
    if($file.StartsWith($libraryPrefix,[StringComparison]::OrdinalIgnoreCase)){
      @{file=$file;ratio=$item['Position'].AsDouble;seconds=$item['ExitTime'].AsDouble;time=$item['LastPlay'].AsDateTime.ToUniversalTime().ToString('o')}
    }
  }
  ConvertTo-Json -InputObject @($items) -Compress
} finally { $db.Dispose() }
