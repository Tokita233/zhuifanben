const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const READ_CFG = path.join(ROOT, 'installer', 'read-config.ps1');
const SAVE_CFG = path.join(ROOT, 'installer', 'save-config.ps1');

function runPs(script, args = [], envExtra = {}) {
  return execFileSync(PS, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], {
    env: { ...process.env, ...envExtra },
    encoding: 'utf8',
    timeout: 20000
  });
}

test('fresh install simulation in Chinese path with spaces initializes todos.json and portable qBittorrent.ini cleanly', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zfb-fresh-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const dataDir = path.join(tmp, '数据目录');
  const instDir = path.join(tmp, '追番本 安装测试');
  const animeDir = path.join(tmp, '我的番剧 库');
  const outIni = path.join(tmp, 'saved.ini');

  // Copy node.exe shim into instDir\runtime\node.exe so save-config.ps1 exercises real PBKDF2 generation
  fs.mkdirSync(path.join(instDir, 'runtime'), { recursive: true });
  fs.copyFileSync(process.execPath, path.join(instDir, 'runtime', 'node.exe'));

  // 1) read-config.ps1 on brand-new machine (no todos.json yet) succeeds cleanly
  runPs(READ_CFG, ['-Out', outIni], { ZFB_DATA_DIR: dataDir });
  const initRead = fs.readFileSync(outIni, 'utf16le');
  assert(initRead.includes('[Settings]'));

  // 2) save-config.ps1 writes todos.json, creates animeDir, and generates qBittorrent.ini
  runPs(SAVE_CFG, [], {
    ZFB_DATA_DIR: dataDir,
    ZFB_INSTDIR: instDir,
    ZFB_CFG_ROOT: animeDir,
    ZFB_CFG_PLAYER: 'C:\\Program Files\\Windows Media Player\\wmplayer.exe',
    ZFB_CFG_QB: 'http://127.0.0.1:8085',
    ZFB_INSTALL_QB: '1',
    HTTP_PROXY: '',
    HTTPS_PROXY: '',
    ALL_PROXY: ''
  });

  const todosPath = path.join(dataDir, 'todos.json');
  assert(fs.existsSync(todosPath), 'todos.json should be created');
  assert(fs.existsSync(animeDir), 'animeDir should be created automatically');
  const todos = JSON.parse(fs.readFileSync(todosPath, 'utf8'));
  assert.deepEqual(todos.tasks, []);
  assert.equal(todos.settings.downloads.root, animeDir);
  assert.equal(todos.settings.downloads.qb, 'http://127.0.0.1:8085');

  const qbIniPath = path.join(instDir, 'qBittorrent', 'profile', 'qBittorrent', 'config', 'qBittorrent.ini');
  assert(fs.existsSync(qbIniPath), 'qBittorrent.ini should be created');
  const ini = fs.readFileSync(qbIniPath, 'utf8');
  assert(ini.includes('Session\\DefaultSavePath=' + animeDir.replace(/\\/g, '/')));
  assert(ini.includes('Advanced\\updateCheck=false'));
  assert(ini.includes('LocalHostAuth=false'));
  assert(ini.includes('Port=8085'));
  assert(ini.includes('Proxy\\Profiles\\BitTorrent=false'));
  assert(ini.includes('Proxy\\Profiles\\RSS=true'));
  assert(/Password_PBKDF2=@ByteArray\([A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+\)/.test(ini), 'unique random PBKDF2 hash should be generated');
});

test('upgrade simulation preserves all anime tasks, LAN qB credentials, RSS rules, library prefs, and qB torrents', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zfb-upgrade-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const dataDir = path.join(tmp, 'user-data');
  const instDir = path.join(tmp, '追番本 升级目录');
  const animeDir = path.join(tmp, 'AnimeStore');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(animeDir, { recursive: true });

  // Seed existing rich user data (tasks + LAN NAS qB + rssChecked + library-settings.json)
  const originalTodos = {
    tasks: [
      { id: 't1', title: '葬送的芙莉莲', kind: 'media', media: { status: 'watching', progress: 12, total: 28, rating: 9.5 } },
      { id: 't2', title: '冰之城墙 第2期', kind: 'media', media: { status: 'watching', progress: 3, total: 12 } }
    ],
    settings: {
      theme: 'dark',
      tzConvert: true,
      watchPercent: 85,
      rssChecked: { '["uid1","测试RSS"]': '[["warn"],[1]]' },
      downloads: {
        root: animeDir,
        player: 'C:\\Players\\mpv.exe',
        qb: 'http://192.168.1.50:8080',
        allowLan: true,
        qbUser: 'nasadmin',
        qbPass: 'keep-me-intact'
      }
    }
  };
  fs.writeFileSync(path.join(dataDir, 'todos.json'), JSON.stringify(originalTodos, null, 2), 'utf8');
  const libPrefsPath = path.join(dataDir, 'library-settings.json');
  fs.writeFileSync(libPrefsPath, JSON.stringify({ localBindings: '[["foo",{"id":"t2","offset":12}]]' }), 'utf8');

  // Seed existing portable qB config + BT_backup torrent + RSS feeds.json
  const qbCfgDir = path.join(instDir, 'qBittorrent', 'profile', 'qBittorrent', 'config');
  const qbBtDir = path.join(instDir, 'qBittorrent', 'profile', 'qBittorrent', 'data', 'BT_backup');
  fs.mkdirSync(qbCfgDir, { recursive: true });
  fs.mkdirSync(qbBtDir, { recursive: true });
  fs.writeFileSync(path.join(qbBtDir, 'sample.fastresume'), 'keep-torrent-data');
  fs.writeFileSync(path.join(qbCfgDir, 'qBittorrent.ini'), [
    '[BitTorrent]',
    'Session\\DefaultSavePath=E:/MyAnime',
    '',
    '[Preferences]',
    'General\\Locale=zh_CN',
    '',
    '[WebUI]',
    'Port=8080',
    'Username=customuser',
    ''
  ].join('\r\n'), 'utf8');

  // 1) read-config.ps1 reads previous config accurately
  const outIni = path.join(tmp, 'saved.ini');
  runPs(READ_CFG, ['-Out', outIni], { ZFB_DATA_DIR: dataDir });
  const savedIni = fs.readFileSync(outIni, 'utf16le');
  assert(savedIni.includes('root=' + animeDir));
  assert(savedIni.includes('player=C:\\Players\\mpv.exe'));
  assert(savedIni.includes('qb=http://192.168.1.50:8080'));

  // 2) save-config.ps1 upgrades config without losing tasks, LAN creds, rssChecked, or qB tasks
  runPs(SAVE_CFG, [], {
    ZFB_DATA_DIR: dataDir,
    ZFB_INSTDIR: instDir,
    ZFB_CFG_ROOT: animeDir,
    ZFB_CFG_PLAYER: 'C:\\Players\\mpv.exe',
    ZFB_CFG_QB: 'http://192.168.1.50:8080',
    ZFB_INSTALL_QB: '1'
  });

  const afterTodos = JSON.parse(fs.readFileSync(path.join(dataDir, 'todos.json'), 'utf8'));
  assert.deepEqual(afterTodos.tasks, originalTodos.tasks);
  assert.equal(afterTodos.settings.theme, 'dark');
  assert.equal(afterTodos.settings.watchPercent, 85);
  assert.deepEqual(afterTodos.settings.rssChecked, originalTodos.settings.rssChecked);
  assert.equal(afterTodos.settings.downloads.allowLan, true);
  assert.equal(afterTodos.settings.downloads.qbUser, 'nasadmin');
  assert.equal(afterTodos.settings.downloads.qbPass, 'keep-me-intact');
  assert.equal(fs.readFileSync(libPrefsPath, 'utf8'), JSON.stringify({ localBindings: '[["foo",{"id":"t2","offset":12}]]' }));
  assert.equal(fs.readFileSync(path.join(qbBtDir, 'sample.fastresume'), 'utf8'), 'keep-torrent-data');

  const upgradedIni = fs.readFileSync(path.join(qbCfgDir, 'qBittorrent.ini'), 'utf8');
  assert(upgradedIni.includes('Session\\DefaultSavePath=E:/MyAnime'), 'existing save path preserved');
  assert(upgradedIni.includes('Username=customuser'), 'existing WebUI username preserved');
  assert(upgradedIni.includes('Advanced\\updateCheck=false'), 'updateCheck=false injected cleanly on upgrade');
});

test('missing player and missing drive degrade gracefully without crashing', async (t) => {
  const lib = require('./library');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zfb-noplayer-'));
  t.after(() => {
    lib.configure();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const videoPath = path.join(tmp, '[Group] 测试番 - 01 [1080p].mp4');
  fs.writeFileSync(videoPath, 'fake-mp4');
  const missingPlayer = path.join(tmp, 'nonexistent-player.exe');

  // status() cleanly reports missing drive & missing player without throwing
  const stBad = await lib.status({ root: 'Z:\\DefinitelyMissingDrive\\Anime', player: missingPlayer, qb: 'http://127.0.0.1:8080' }, false);
  assert.equal(stBad.root, false);
  assert.equal(stBad.player, false);

  // play() throws clear Chinese guidance when player .exe does not exist
  lib.configure({ root: tmp, player: missingPlayer, qb: 'http://127.0.0.1:8080' });
  const scanned = await lib.scan(true);
  assert.equal(scanned.files.length, 1);
  assert.throws(() => lib.play(videoPath), /未找到播放器/);
});

test('public release hygiene: consistent version, zero personal paths, and remove-files.nsh covers all app files', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'package.json'), 'utf8'));
  const ver = pkg.version;
  assert(/^\d+\.\d+\.\d+$/.test(ver));

  const csproj = fs.readFileSync(path.join(ROOT, 'native', 'Lite.csproj'), 'utf8');
  assert(csproj.includes(`<Version>${ver}</Version>`), 'Lite.csproj version mismatch');
  assert(csproj.includes('<TargetFramework>net8.0-windows10.0.19041.0</TargetFramework>'), 'Lite.csproj needs Windows 10 TFM for WebView2CompositionControl widget');
  assert(csproj.includes('<SatelliteResourceLanguages>zh-Hans</SatelliteResourceLanguages>'), 'Lite.csproj should strip unused foreign language packs');

  const nsi = fs.readFileSync(path.join(ROOT, 'installer', 'installer-with-qb.nsi'), 'utf8');
  assert(nsi.includes(`!define APP_VERSION "${ver}"`), 'NSI APP_VERSION mismatch');
  assert(nsi.includes(`VIProductVersion "${ver}.0"`), 'NSI VIProductVersion mismatch');
  assert(nsi.includes(`追番本-${ver}-win-x64-安装-含qB.exe`), 'NSI OUT_FILE version mismatch');

  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert(readme.includes(`v${ver}`), 'README version mismatch');
  const guide = fs.readFileSync(path.join(ROOT, '使用说明.txt'), 'utf8');
  assert(guide.includes(ver), '使用说明.txt version mismatch');
  const appJs = fs.readFileSync(path.join(ROOT, 'app', 'app.js'), 'utf8');
  assert(appJs.includes(`APP_VER = '${ver}'`), 'app.js fallback APP_VER mismatch');
  const bangumi = require('./bangumi');
  assert(bangumi.UA.includes(`Zhuifanben/${ver}`), 'bangumi.UA version mismatch');

  // Privacy & dev-path leak check across all public source files
  const scanDirs = [path.join(ROOT, 'app'), path.join(ROOT, 'native'), path.join(ROOT, 'installer')];
  const forbidden = [/Zin0c/i, /日常软件/, /OpenAI\.CodexPrimaryRuntime/i, /D:\\Agent/i];
  function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['bin', 'obj', 'node_modules'].includes(ent.name)) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(js|cjs|cs|csproj|html|css|nsi|nsh|ps1|json|md|txt)$/i.test(ent.name) && ent.name !== 'installer-audit.test.js') {
        const text = fs.readFileSync(full, 'utf8');
        for (const re of forbidden) {
          assert(!re.test(text), `Personal/dev string ${re} leaked in ${path.relative(ROOT, full)}`);
        }
      }
    }
  }
  for (const d of scanDirs) walk(d);

  // remove-files.nsh must cover every shipped file in app/ (excluding *.test.js) and 使用说明.txt
  const nsh = fs.readFileSync(path.join(ROOT, 'installer', 'remove-files.nsh'), 'utf8');
  const deleted = new Set();
  for (const m of nsh.matchAll(/^Delete "\$INSTDIR\\(.+)"$/gm)) deleted.add(m[1].toLowerCase());
  assert(deleted.has('使用说明.txt'), 'remove-files.nsh missing 使用说明.txt');
  function checkApp(dir, relPrefix = 'app') {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      const rel = relPrefix + '\\' + ent.name;
      if (ent.isDirectory()) checkApp(full, rel);
      else if (!ent.name.endsWith('.test.js')) {
        assert(deleted.has(rel.toLowerCase()), `remove-files.nsh missing shipped file: ${rel}`);
      }
    }
  }
  checkApp(path.join(ROOT, 'app'));
});
