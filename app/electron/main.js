const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell, screen, Notification, session } = require('./runtime');
const path = require('path');
const fs = require('fs');
const Store = require('./store');
const yuc = require('./yuc');
const ag = require('./ag');
const mikan = require('./mikan');
const anilist = require('./anilist');
const netproxy = require('./netproxy');

const ROOT = path.join(__dirname, '..');
const ICON = path.join(__dirname, 'assets', 'icon.ico');

let mainWin = null;
let widgetWin = null;
let tray = null;
let dataStore = null;
let uiStore = null;
let ui = { widget: { visible: false, alwaysOnTop: true, bounds: null, opacity: 0.94 }, hintShown: false };
let reopening = false;
// 开机自启时静默启动：只显示桌面小组件，不弹主窗口
const SILENT = process.argv.includes('--silent');

app.setAppUserModelId('com.local.todo.library');
// 新版首次启动时复制旧数据，之后独立保存。
// 自检模式（TODO_SELFTEST=1）必须隔离，改用临时目录，绝不能碰用户真实数据
const SELFTEST = process.env.TODO_SELFTEST === '1';
const portable=fs.existsSync(path.join(path.dirname(process.execPath),'portable.flag'));
const USER_DATA_DIR = process.env.ZFB_LITE_DATA || (SELFTEST
  ? path.join(require('os').tmpdir(), 'zhuifanben-selftest')
  : portable?path.join(path.dirname(process.execPath),'Data'):path.join(app.getPath('appData'), 'LocalTodoLibrary'));
app.setPath('userData', USER_DATA_DIR);

// 少数显卡驱动下 GPU 进程会崩溃导致整个应用退出：
// 支持 --no-gpu / TODO_NO_GPU=1 手动关闭硬件加速，并在崩溃时自动降级重启一次。
const NO_GPU = process.argv.includes('--disable-gpu') || process.argv.includes('--no-gpu') || process.env.TODO_NO_GPU === '1';
if (NO_GPU) app.disableHardwareAcceleration();
let gpuFallbackDone = false;
app.on('child-process-gone', (e, details) => {
  if (details && details.type === 'GPU' && !NO_GPU && !gpuFallbackDone) {
    gpuFallbackDone = true;
    app.relaunch({ args: process.argv.slice(1).filter(a => a.indexOf('--disable-gpu') !== 0).concat(['--disable-gpu']) });
    app.exit(0);
  }
});

function iconPath() {
  return ICON;
}

function initPaths() {
  const target = path.join(USER_DATA_DIR,'todos.json');
  const legacy = path.join(app.getPath('appData'),'LocalTodo','todos.json');
  if (!process.env.ZFB_LITE_DATA && !SELFTEST && !portable && !fs.existsSync(target) && fs.existsSync(legacy)) {
    const original = fs.readFileSync(legacy,'utf8');
    if (!Array.isArray(JSON.parse(original).tasks)) throw Error('原追番数据格式异常');
    fs.mkdirSync(USER_DATA_DIR,{recursive:true});
    fs.writeFileSync(target+'.tmp-import',original);
    fs.renameSync(target+'.tmp-import',target);
  }
  dataStore = new Store(path.join(app.getPath('userData'), 'todos.json'), { backup: true, prefix: 'todos' });
  if(fs.existsSync(target)&&!Array.isArray(dataStore.read()?.tasks))throw Error('追番数据无法读取，已停止写入。请检查 '+target+' 和 backups。')
  if(!SELFTEST)require('./backup')(ROOT,USER_DATA_DIR)
  uiStore = new Store(path.join(app.getPath('userData'), 'ui-state.json'),{backup:true,prefix:'ui'});
  const saved = uiStore.read();
  if (saved && typeof saved === 'object') {
    ui = Object.assign(ui, saved);
  } else {
    ui.widget.visible = false;   // 旧版可能已有小组件，新版按需开启。
    saveUI();
  }
  if (!ui.widget) ui.widget = { visible: false, alwaysOnTop: true, bounds: null, opacity: 0.94 };
  if (typeof ui.widget.opacity !== 'number') ui.widget.opacity = 0.94;
  ui.widget.opacity = clampOpacity(ui.widget.opacity);
  const legacyNotify=typeof ui.notify==='boolean'?ui.notify:null;
  if (typeof ui.downloadNotify !== 'boolean') ui.downloadNotify=legacyNotify??true;
  if (typeof ui.notify !== 'boolean') ui.notify=false;
  if (typeof ui.rssNotify !== 'boolean') ui.rssNotify=true;
  if (typeof ui.closeToTray !== 'boolean') ui.closeToTray=true;
  if (!ui.notifiedLog || typeof ui.notifiedLog !== 'object') ui.notifiedLog = {};
  notifyEnabled = ui.notify;
}
function saveUI() {
  try { uiStore.write(ui); } catch (e) { /* 忽略 */ }
}
function clampOpacity(v) {
  const n = Number(v);
  if (!isFinite(n)) return 0.94;
  return Math.min(1, Math.max(0.25, Math.round(n * 100) / 100));
}

function debounce(fn, ms) {
  let t = null;
  return function () {
    clearTimeout(t);
    t = setTimeout(fn, ms);
  };
}

/* ---------------- 主窗口 ---------------- */
function createMain() {
  mainWin = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 940,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f5f6fa',
    title: '追番本',
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  if (ui.mainBounds) {
    try { mainWin.setBounds(visibleBounds(ui.mainBounds,940,620)); } catch {}
  }
  mainWin.webContents.on('will-navigate', event => event.preventDefault());
  mainWin.loadFile(path.join(ROOT, 'index.html'));
  mainWin.once('ready-to-show', () => {
    if(ui.mainMaximized)mainWin.maximize();
    if(!SILENT)mainWin.show();
  });
  mainWin.on('close', (e) => {
    if (!app.isQuitting) {
      if(!ui.closeToTray){e.preventDefault();app.isQuitting=true;setImmediate(()=>app.quit());return;}
      e.preventDefault();
      mainWin.hide();
      showTrayHint();
    }
  });
  function persistWindow(){
    if(!mainWin||mainWin.isDestroyed()||mainWin.isMinimized())return
    ui.mainBounds=mainWin.getNormalBounds()
    ui.mainMaximized=mainWin.isMaximized()
    saveUI()
  }
  const persist=debounce(persistWindow,500)
  mainWin.on('close',persistWindow)
  mainWin.on('maximize',persist)
  mainWin.on('unmaximize',persist)
  mainWin.on('resize', persist);
  mainWin.on('move', persist);
  mainWin.on('closed', () => { mainWin = null; });
}

function openMain() {
  if (!mainWin) createMain();
  else {
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  }
}

/* ---------------- 桌面小组件 ---------------- */
function defaultWidgetBounds() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - 344, y: wa.y + 24, width: 328, height: 470 };
}

// 显示器断开、重新排列或缩放后，旧坐标可能落在所有屏幕之外。
function visibleBounds(saved,minWidth=250,minHeight=240) {
  const fallback = defaultWidgetBounds();
  if (!saved || !['x', 'y', 'width', 'height'].every(k => Number.isFinite(saved[k]))) return fallback;
  const displays = screen.getAllDisplays();
  const overlap = wa => Math.max(0, Math.min(saved.x + saved.width, wa.x + wa.width) - Math.max(saved.x, wa.x)) *
    Math.max(0, Math.min(saved.y + saved.height, wa.y + wa.height) - Math.max(saved.y, wa.y));
  const target = displays.reduce((best, d) => overlap(d.workArea) > overlap(best.workArea) ? d : best, screen.getPrimaryDisplay());
  const wa = target.workArea;
  const width = Math.min(wa.width, Math.max(minWidth, Math.round(saved.width)));
  const height = Math.min(wa.height, Math.max(minHeight, Math.round(saved.height)));
  const position = overlap(wa) > 0 ? saved : { x: wa.x + wa.width - width - 16, y: wa.y + 24 };
  return {
    x: Math.round(Math.max(wa.x, Math.min(position.x, wa.x + wa.width - width))),
    y: Math.round(Math.max(wa.y, Math.min(position.y, wa.y + wa.height - height))),
    width, height
  };
}

function recoverWidgetBounds() {
  if (!widgetWin || widgetWin.isDestroyed()) return;
  const previous = widgetWin.getBounds();
  const next = visibleBounds(previous);
  if (['x', 'y', 'width', 'height'].some(k => previous[k] !== next[k])) widgetWin.setBounds(next);
  ui.widget.bounds = next;
  saveUI();
}

function createWidget() {
  const b = visibleBounds(ui.widget.bounds);
  ui.widget.bounds = b;
  saveUI();
  widgetWin = new BrowserWindow({
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    minWidth: 250,
    minHeight: 240,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: true,
    hasShadow: false,
    skipTaskbar: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    alwaysOnTop: !!ui.widget.alwaysOnTop,
    show: false,
    title: '追番本 · 桌面小组件',
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  widgetWin.loadFile(path.join(ROOT, 'widget.html'));
  widgetWin.setAlwaysOnTop(!!ui.widget.alwaysOnTop, 'floating');
  widgetWin.once('ready-to-show', () => { if (ui.widget.visible) widgetWin.showInactive(); });
  widgetWin.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      hideWidget();
    }
  });
  const persist = debounce(() => {
    if (!widgetWin || widgetWin.isDestroyed()) return;
    ui.widget.bounds = widgetWin.getBounds();
    saveUI();
  }, 400);
  widgetWin.on('move', persist);
  widgetWin.on('resize', persist);
  widgetWin.on('show', () => {
    // 从托盘重新显示时重新读取记录，避免隐藏期间留下旧画面。
    widgetWin.webContents.send('store:changed');
  });
  widgetWin.on('closed', () => { widgetWin = null; });
}

function showWidget() {
  if (!widgetWin || widgetWin.isDestroyed()) createWidget();
  recoverWidgetBounds();
  if (widgetWin.isMinimized()) widgetWin.restore();
  ui.widget.visible = true;
  saveUI();
  widgetWin.setAlwaysOnTop(!!ui.widget.alwaysOnTop, 'floating');
  widgetWin.showInactive();
  refreshTray();
  broadcast('app:state');
  return { visible: true, alwaysOnTop: !!ui.widget.alwaysOnTop };
}

function hideWidget() {
  if (widgetWin && !widgetWin.isDestroyed()) widgetWin.hide();
  ui.widget.visible = false;
  saveUI();
  refreshTray();
  broadcast('app:state');
  return { visible: false, alwaysOnTop: !!ui.widget.alwaysOnTop };
}

function toggleWidget() {
  return ui.widget.visible ? hideWidget() : showWidget();
}

/* ---------------- 广播 / 托盘 ---------------- */
function broadcast(channel, exceptWC, payload) {
  [mainWin, widgetWin].forEach((w) => {
    if (w && !w.isDestroyed() && w.webContents && w.webContents !== exceptWC) {
      w.webContents.send(channel, payload);
    }
  });
}

function buildTrayMenu() {
  if (!tray) return;
  const auto = isAutostartOn();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开追番本', click: () => openMain() },
    { type: 'separator' },
    {
      label: '桌面小组件', type: 'checkbox', checked: !!ui.widget.visible,
      click: (mi) => { mi.checked ? showWidget() : hideWidget(); }
    },
    {
      label: '小组件始终置顶', type: 'checkbox', checked: !!ui.widget.alwaysOnTop,
      click: (mi) => {
        ui.widget.alwaysOnTop = mi.checked;
        saveUI();
        if (widgetWin && !widgetWin.isDestroyed()) widgetWin.setAlwaysOnTop(mi.checked, 'floating');
        broadcast('app:state');
      }
    },
    {
      label: '开机自动启动', type: 'checkbox', checked: auto,
      click: (mi) => setAutostart(mi.checked)
    },
    {
      label: '开播提醒', type: 'checkbox', checked: !!notifyEnabled,
      click: (mi) => setNotifyEnabled(mi.checked)
    },
    { type: 'separator' },
    { label: '打开数据文件夹', click: () => shell.openPath(app.getPath('userData')) },
    { label: '退出', click: () => { app.isQuitting = true; app.quit(); } }
  ]));
}

function refreshTray() {
  if (!tray) return;
  buildTrayMenu();
  tray.setToolTip('追番本' + (ui.widget.visible ? '（小组件已开启）' : ''));
}

function createTray() {
  let img = nativeImage.createFromPath(iconPath());
  if (img.isEmpty()) img = nativeImage.createEmpty();
  tray = new Tray(img);
  tray.on('click', () => {
    if (mainWin && mainWin.isVisible() && !mainWin.isMinimized()) mainWin.hide();
    else openMain();
  });
  refreshTray();
}

function showTrayHint() {
  if (ui.hintShown) return;
  ui.hintShown = true;
  saveUI();
  if (tray) {
    try {
      tray.displayBalloon({
        title: '追番本仍在后台运行',
        content: '关闭窗口不会退出程序：桌面小组件继续显示今日追番进度，可从托盘图标重新打开主窗口。'
      });
    } catch (e) { /* 部分系统不支持气泡 */ }
  }
}

// 便携版（portable）运行时 execPath 位于临时解压目录，必须用原始 exe 路径注册自启
function launchPath() {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}
function isAutostartOn() {
  const p = launchPath();
  try {
    // Windows 下查询必须与写入时的 path/args 组合对得上，两种组合都试一遍
    if (app.getLoginItemSettings({ path: p, args: ['--silent'] }).openAtLogin) return true;
    if (app.getLoginItemSettings({ path: p }).openAtLogin) return true;
    return !!app.getLoginItemSettings().openAtLogin;
  } catch (e) {
    return false;
  }
}
async function setAutostart(on) {
  try {
    // 开机启动时带 --silent：只把桌面小组件放到屏幕上，不弹主窗口
    await app.setLoginItemSettings({ name:'LocalTodoLibrary', openAtLogin: !!on, path: launchPath(), args: !!on ? ['--silent'] : [] });
  } catch (e) { console.error('更改开机自启失败',e.message); }
  refreshTray();
  broadcast('app:state');
  return isAutostartOn();
}

function appState() {
  return {
    visible: !!ui.widget.visible,
    alwaysOnTop: !!ui.widget.alwaysOnTop,
    opacity: ui.widget.opacity,
    autostart: isAutostartOn(),
    notify: !!notifyEnabled, downloadNotify:ui.downloadNotify, rssNotify:ui.rssNotify, closeToTray:ui.closeToTray,
    dataPath: path.join(app.getPath('userData'), 'todos.json')
  };
}

/* ---------------- 季番表抓取（yuc.wiki） ----------------
 * 具体实现见 electron/yuc.js：主进程代理 http 请求，渲染层负责解析。
 */
function seasonCacheDir() {
  return path.join(app.getPath('userData'), 'season-cache');
}

/* ---------------- 到点提醒（系统通知） ----------------
 * 循环规则引擎只在渲染层有一份，所以由渲染层把「今天带时间、未完成」的条目推过来，
 * 主进程只负责掐时间与弹系统通知，避免两套引擎算法不一致。
 */
let notifyTimer = null;
let notifySchedule = { items: [], todayTitles: [], dailySummary: false, summaryTime: '09:00' };
let notifyEnabled = true;

function pad2(n) { return String(n).padStart(2, '0'); }
function todayLocal() { const d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function minutesNow() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
function hhmmToMin(s) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : -1; }

function trimNotifiedLog() {
  const log = ui.notifiedLog || {};
  const keys = Object.keys(log);
  if (keys.length <= 300) return;
  keys.sort((a, b) => (log[a] || 0) - (log[b] || 0));
  keys.slice(0, keys.length - 200).forEach((k) => { delete log[k]; });
  ui.notifiedLog = log;
}

function tickNotify() {
  if (!ui.notifiedLog) ui.notifiedLog = {};
  const today = todayLocal();
  const now = minutesNow();
  let changed = false;
  const sch = (notifySchedule && !Array.isArray(notifySchedule)) ? notifySchedule : { items: [], todayTitles: [] };
  (notifyEnabled ? sch.items || [] : []).forEach((item) => {
    const t = hhmmToMin(item.time);
    if (t < 0) return;
    const diff = now - t;
    // 0~5 分钟的宽限：避免正好睡过那一分钟就漏掉
    if (diff < 0 || diff > 5) return;
    const key = today + '|' + item.id + '|' + item.time;
    if (ui.notifiedLog[key]) return;
    ui.notifiedLog[key] = Date.now();
    changed = true;
    try {
      if (!Notification.isSupported()) return;
      const n = new Notification({
        title: '追番本 · ' + item.time + ' 该追番了',
        body: (item.title || '(未命名)') + (item.extra ? '　' + item.extra : ''),
        icon: iconPath(),
        silent: false
      });
      n.on('click', () => {
        openMain();
        if (mainWin) {
          const send = () => mainWin.webContents.send('open-task', item.id);
          if (mainWin.webContents.isLoading()) mainWin.webContents.once('did-finish-load', send);
          else send();
        }
      });
      n.show();
    } catch (e) { /* 系统不支持通知时静默 */ }
  });
  // 每日更新汇总：到点提醒一次「今天更新 N 部」
  if (sch.dailySummary && (sch.todayTitles || []).length) {
    const st = hhmmToMin(sch.summaryTime || '09:00');
    const dkey = today + '|daily-summary';
    if (st >= 0 && now - st >= 0 && now - st <= 5 && !ui.notifiedLog[dkey]) {
      ui.notifiedLog[dkey] = Date.now();
      changed = true;
      try {
        if (Notification.isSupported()) {
          const titles = sch.todayTitles.slice(0, 5).join('、');
          const more = sch.todayTitles.length > 5 ? (' 等 ' + sch.todayTitles.length + ' 部') : '';
          const n = new Notification({
            title: '追番本 · 今天更新 ' + sch.todayTitles.length + ' 部',
            body: titles + more,
            icon: iconPath(),
            silent: false
          });
          n.on('click', () => openMain());
          n.show();
        }
      } catch (e) { /* 忽略 */ }
    }
  }
  if (changed) { trimNotifiedLog(); saveUI(); }
}

function startNotifyScheduler() {
  if (notifyTimer) clearInterval(notifyTimer);
  notifyTimer = setInterval(tickNotify, 25000);
  tickNotify();
}

function setNotifyEnabled(v) {
  notifyEnabled = !!v;
  ui.notify = notifyEnabled;
  saveUI();
  if (notifyEnabled) startNotifyScheduler();
  refreshTray();
  broadcast('app:state');
  return notifyEnabled;
}

/* ---------------- 资料补全 / 资源搜索（多源） ----------------
 * 第二数据源：AniList（不索引中文，优先用 yuc.wiki 抓到的日文原名去查，命中率高、速度快）
 * 兜底数据源：Anime Garden /subjects（中文可查，但接口偏慢）
 * 资源磁链：Anime Garden /resources（聚合动漫花园/蜜柑/萌番组）+ 蜜柑计划直连解析
 */
function pickByKeyword(list, keyword) {
  const key = ag.normName(keyword);
  if (!key) return null;
  let best = null, bestScore = 0;
  (list || []).forEach((m) => {
    [m.native, m.romaji, m.english].forEach((n) => {
      const k = ag.normName(n);
      if (!k || k.length < 3) return;
      let s = 0;
      if (k === key) s = 1000;
      else if (k.indexOf(key) >= 0 || key.indexOf(k) >= 0) s = 500 + Math.min(k.length, key.length);
      if (s > bestScore) { bestScore = s; best = m; }
    });
  });
  return bestScore >= 100 ? best : null;
}

async function enrichTitle(keyword, jpName) {
  const tries = [];
  if (jpName && jpName !== keyword) tries.push(jpName);
  tries.push(keyword);
  // 1) AniList
  for (let i = 0; i < tries.length; i++) {
    try {
      const list = await anilist.searchAnime(tries[i]);
      const hit = pickByKeyword(list, tries[i]);
      if (hit) {
        return {
          ok: true, source: 'anilist', matched: hit.native || hit.romaji,
          activedAt: hit.startDate, episodes: hit.episodes, score: hit.score,
          cover: hit.cover || '',
          candidates: list.slice(0, 5).map((x) => x.native || x.romaji)
        };
      }
    } catch (e) { /* 换下一个关键词/数据源 */ }
  }
  // 2) Anime Garden 兜底
  try {
    const r = await ag.enrichTitle(keyword);
    if (r.ok) r.source = 'animes.garden';
    return r;
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

async function searchResourcesAll(keyword, opts) {
  const o = opts || {};
  const out = { ok: true, list: [], sources: [], error: '' };
  const tasks = [];
  if(o.source!=="mikan")tasks.push(ag.searchResources(keyword, { page: o.page || 1, pageSize: o.pageSize || 20 })
    .then((l) => out.sources.push({ name: 'Anime Garden', ok: true, count: l.length }) && l)
    .catch((e) => { out.sources.push({ name: 'Anime Garden', ok: false, error: String((e && e.message) || e) }); return []; }));
  if(o.source!=="ag")tasks.push(mikan.searchResource(keyword, { page: o.page || 1, pageSize: o.pageSize || 60, timeoutMs: 8000 })
    .then((r) => { out.sources.push({ name: '蜜柑计划', ok: r.ok, count: r.list.length, total: r.total || 0, hasMore: !!r.hasMore, api: !!r.api, error: r.error || '' }); return r.list; })
    .catch((e) => { out.sources.push({ name: '蜜柑计划', ok: false, error: String((e && e.message) || e) }); return []; }));
  const results = await Promise.all(tasks);
  const seen = {};
  results.forEach((l) => (l || []).forEach((x) => {
    if (!x.magnet || seen[x.magnet]) return;
    seen[x.magnet] = 1;
    out.list.push(x);
  }));
  out.list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  if (!out.list.length) {
    out.ok = false;
    out.error = out.sources.map((s) => s.name + (s.ok ? '（0 条）' : '（' + (s.error || '不可用') + '）')).join('，');
  }
  return out;
}

// 源连通性检查：让用户在自己的网络环境下先看看哪些源能通
async function checkSources() {
  const list = [];
  const probe = (name, fn) => fn()
    .then((r) => list.push({ name: name, ok: true, info: r }))
    .catch((e) => list.push({ name: name, ok: false, info: String((e && e.message) || e) }));
  await Promise.all([
    probe('yuc.wiki（季番表）', async () => {
      const r = await yuc.fetchSeason(yuc.quarterOf(new Date()), seasonCacheDir());
      if (!r.ok) throw new Error(r.error);
      return (r.html.match(/class="div_date"/g) || []).length + ' 部条目';
    }),
    probe('Anime Garden（磁链 / 资料）', async () => {
      const l = await ag.searchResources('测试', { pageSize: 1 });
      return l.length + ' 条结果';
    }),
    probe('AniList（资料补全）', async () => {
      const l = await anilist.searchAnime('ダンダダン');
      return l.length + ' 条候选';
    }),
    probe('蜜柑计划 mikanime.tv', async () => {
      const r = await mikan.searchResource('测试', { pageSize: 1, timeoutMs: 12000, site: 'https://mikanime.tv' });
      if (!r.ok) throw new Error(r.error);
      return r.list.length + ' 条结果' + (r.api ? '（API v1）' : '（HTML）');
    }),
    probe('蜜柑计划 mikanani.kas.pub', async () => {
      const r = await mikan.searchResource('测试', { pageSize: 1, timeoutMs: 12000, site: 'https://mikanani.kas.pub' });
      if (!r.ok) throw new Error(r.error);
      return r.list.length + ' 条结果' + (r.api ? '（API v1）' : '（HTML）');
    }),
    probe('蜜柑计划 mikanani.me', async () => {
      const r = await mikan.searchResource('测试', { pageSize: 1, timeoutMs: 12000, site: 'https://mikanani.me' });
      if (!r.ok) throw new Error(r.error);
      return r.list.length + ' 条结果' + (r.api ? '（API v1）' : '（HTML）');
    }),
    probe('kisssub.org', async () => {
      await netproxy.fetchText('https://www.kisssub.org/search.php?keyword=test', { timeoutMs: 12000 });
      return '连接成功，访问时可能需要验证码';
    })
  ]);
  return { proxy: netproxy.proxyRules(), list: list };
}

/* ---------------- IPC ---------------- */
function registerIpc() {
  const library = require('./library');
  const prefStore=new Store(path.join(USER_DATA_DIR,'library-settings.json'),{backup:true,prefix:'library'})
  ipcMain.on('library:prefs',(event,values)=>{
    if(event.sender!==mainWin?.webContents){event.returnValue=null;return}
    if(values===undefined){event.returnValue=prefStore.read();return}
    try{prefStore.write(values);event.returnValue=true}catch{event.returnValue=false}
  })
  const backup=require('./restore')
  dataStore.bundle=data=>backup.bundle(data,ui,prefStore.read())
  ipcMain.handle('store:export',(e,data)=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效')
    return dataStore.bundle(data)
  })
  const libraryConfig = require('./library-config');
  const settingsOnDisk=()=>dataStore.read()?.settings?.downloads;
  const configureLibrary=data=>{
    try { return library.configure(data?.settings?.downloads); }
    catch {return library.configure();}
  };
  configureLibrary(dataStore.read());
  let syncEnabled=false
  async function checkPlayback(){
    if(!syncEnabled||!mainWin||mainWin.isDestroyed())return
    try{
      const records=await library.changedHistory()
      if(records&&syncEnabled&&mainWin&&!mainWin.isDestroyed())mainWin.webContents.send('library:history',records)
    }catch(err){console.warn('播放记录暂不可用',err.message)}
  }
  ipcMain.on('library:watchHistory',(e,enabled)=>{
    if(e.sender===mainWin?.webContents)syncEnabled=enabled===true
  })
  app.on('browser-window-focus',(_,win)=>{if(win===mainWin)checkPlayback()})
  setInterval(checkPlayback,2000).unref()
  let rssErrors=null;
  ipcMain.handle('library:settingsStatus',(e,value)=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效');
    return library.status(value);
  });
  ipcMain.handle('library:settingsGet',(e)=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效');
    try{return libraryConfig.normalize(settingsOnDisk());}catch{return libraryConfig.defaults;}
  });
  ipcMain.handle('settings:windowAndAlerts',(e,values)=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效');
    for(const k of ['closeToTray','downloadNotify','rssNotify']){
      if(typeof values?.[k]==='boolean')ui[k]=values[k];
    }
    uiStore.write(ui);
    return appState();
  });
  ipcMain.handle('settings:diagnostics',e=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效');
    return {version:app.getVersion(),platform:process.platform,arch:process.arch,electron:process.versions.electron,webview:process.env.ZFB_WEBVIEW,
      dataPath:USER_DATA_DIR,notifications:Notification.isSupported()};
  });
  ipcMain.handle('settings:logs',e=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效');
    const dir=path.join(USER_DATA_DIR,'logs');
    fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,'app.log');
    if(!fs.existsSync(file))fs.writeFileSync(file,'');
    return shell.openPath(file);
  });
  ipcMain.handle('store:snapshot',e=>{
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效');
    if(!fs.existsSync(dataStore.file)) dataStore.write({tasks:[],settings:{}});
    dataStore.snapshot(true);
    return dataStore.listBackups().at(-1)?.mtime ?? null;
  });
  let known,summary={ready:[],jobs:[],online:false}
  ipcMain.handle('resource:queue',e=>{
    if(e.sender===mainWin?.webContents)return library.queue()
  })
  ipcMain.handle('resource:rss',(e,hash,confirm,hint)=>{
    if(e.sender!==mainWin?.webContents||typeof hash!=='string')throw Error('窗口无效')
    const safeHint=hint&&typeof hint==='object'?{bangumiId:hint.bangumiId,subtitleGroupId:hint.subtitleGroupId}:null
    return library.rss(hash,confirm,safeHint)
  })
  ipcMain.handle('resource:add',(e,magnet)=>{
    if(e.sender===mainWin?.webContents)return library.add(magnet)
  })
  ipcMain.handle('library:reveal',(event,file)=>{
    if(event.sender!==mainWin?.webContents)throw Error('窗口无效')
    library.reveal(file)
  })
  ipcMain.handle('library:transfers',event=>{
    if(event.sender!==mainWin?.webContents)return
    return library.transfers()
  })
  ipcMain.on('library:summary',(event,value)=>{
    if(event.sender!==mainWin?.webContents)return
    if(Array.isArray(value.issues)){
      const fresh=value.issues.filter(x=>rssErrors&&!rssErrors.has(x))
      rssErrors=new Set(value.issues)
      if(fresh.length&&ui.rssNotify&&!SELFTEST&&Notification.isSupported()){
        const n=new Notification({title:'RSS 异常提醒',body:fresh.slice(0,3).join('\n'),icon:ICON})
        n.on('click',openMain)
        n.show()
      }
    }
    summary=value
    if(widgetWin&&!widgetWin.isDestroyed())widgetWin.webContents.send('library:changed',value)
  })
  ipcMain.handle('library:summary',()=>summary)
  ipcMain.handle('library:scan',async (event,force,revisions)=>{
    if(event.sender!==mainWin?.webContents)throw Error('窗口无效')
    const data=await library.scan(force)
    if(data.online){
      const completed=data.files.filter(f=>f.hash)
      const fresh=completed.filter(f=>known&&!known.has(f.file))
      known=new Set(completed.map(f=>f.file))
      if(fresh.length&&ui.downloadNotify&&!SELFTEST&&Notification.isSupported()){
        const first=fresh.sort((a,b)=>a.ep-b.ep)[0]
        const n=new Notification({title:'下载完成 · 点击播放'+(fresh.length>1?'（共 '+fresh.length+' 个文件）':''),body:first.name,icon:ICON})
        n.on('click',async ()=>{
          try{await library.play(first.file)}
          catch{openMain();require('./runtime').dialog.showErrorBox('播放失败','文件已移动或播放器不可用，请刷新本地库。')}
        })
        n.show()
      }
    }
    return require('./scan-reply').scanReply(data,force?null:revisions)
  })
  ipcMain.handle('library:play',(event,file)=>{
    if(event.sender!==mainWin?.webContents && event.sender!==widgetWin?.webContents)throw Error('窗口无效')
    return library.play(file)
  })

  ipcMain.handle('store:load', () => dataStore.read());
  ipcMain.handle('store:save', (e, data, forceBackup) => {
    if(data?.settings?.downloads)libraryConfig.normalize(data.settings.downloads);
    dataStore.write(data && typeof data === 'object' ? data : { tasks: [], settings: {} }, { forceBackup: !!forceBackup });
    if(configureLibrary(data)){known=undefined;rssErrors=null;}
    broadcast('store:changed', e.sender);
    return true;
  });

  ipcMain.handle('widget:show', () => showWidget());
  ipcMain.handle('widget:hide', () => hideWidget());
  ipcMain.handle('widget:toggle', () => toggleWidget());
  ipcMain.handle('widget:setTop', (e, v) => {
    ui.widget.alwaysOnTop = !!v;
    saveUI();
    if (widgetWin && !widgetWin.isDestroyed()) widgetWin.setAlwaysOnTop(!!v, 'floating');
    refreshTray();
    broadcast('app:state');
    return ui.widget.alwaysOnTop;
  });

  // 拖滑块会高频调用，落盘做防抖
  const persistUI = debounce(saveUI, 400);
  ipcMain.handle('widget:setOpacity', (e, v) => {
    ui.widget.opacity = clampOpacity(v);
    persistUI();
    broadcast('widget:opacity', null, ui.widget.opacity);
    return ui.widget.opacity;
  });

  ipcMain.handle('app:getState', () => appState());
  ipcMain.handle('app:setAutostart', (e, v) => setAutostart(v));
  ipcMain.handle('app:openData', async () => !(await shell.openPath(app.getPath('userData'))));
  ipcMain.handle('app:openExternal', (e, url) => {
    // 允许网页链接与 BT/下载协议（磁链交给系统默认 BT 客户端）
    if (typeof url === 'string' && /^(https?|magnet|thunder|ed2k):/i.test(url)) shell.openExternal(url);
    return true;
  });
  ipcMain.handle('app:openMain', () => { openMain(); return true; });
  ipcMain.handle('app:openTask', (e, id) => {
    openMain();
    if (mainWin) {
      const send = () => mainWin.webContents.send('open-task', id);
      if (mainWin.webContents.isLoading()) mainWin.webContents.once('did-finish-load', send);
      else setTimeout(send, 120);
    }
    return true;
  });
  ipcMain.handle('app:quit', () => { app.isQuitting = true; app.quit(); return true; });

  // 数据备份：列出快照 / 用最近一份还原
  ipcMain.handle('store:listBackups', () => dataStore.listBackups().reverse());
  function restoreData(e,data){
    if(e.sender!==mainWin?.webContents)throw Error('窗口无效')
    const next=backup.restore(data,ui,{dataStore,uiStore,prefStore})
    if(next!==ui){
      ui=next
      setNotifyEnabled(ui.notify)
      if(ui.widget.visible)showWidget()
      else hideWidget()
      broadcast('widget:opacity',null,ui.widget.opacity)
    }
    broadcast('store:changed',e.sender)
    return {ok:true,tasks:data.tasks.length}
  }
  ipcMain.handle('store:import',restoreData)
  function restoreEntry(e,entry){
    if(!entry)return {ok:false,error:'找不到这份备份'}
    const data=JSON.parse(fs.readFileSync(entry.path,'utf8'))
    return {...restoreData(e,data),from:entry.name}
  }
  ipcMain.handle('store:restoreBackup',(e,name)=>restoreEntry(e,dataStore.listBackups().find(item=>item.name===name)))
  ipcMain.handle('store:restoreLatest',e=>restoreEntry(e,dataStore.listBackups().at(-1)))

  // 新番表：按季度抓取 yuc.wiki 页面（返回原始 HTML 交给渲染层解析）
  ipcMain.handle('season:fetch', (e, quarter) => yuc.fetchSeason(quarter, seasonCacheDir()));
  ipcMain.handle('season:cached', (e, quarter) => {
    if (typeof quarter !== 'string' || !/^\d{4}(01|04|07|10)$/.test(quarter)) return { ok: false };
    try {
      const dir = seasonCacheDir();
      const html = fs.readFileSync(path.join(dir, quarter + '.html'), 'utf8');
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(path.join(dir, quarter + '.json'), 'utf8')); } catch (err) {}
      return { ok: true, html, fetchedAt: meta.fetchedAt || 0, url: 'http://yuc.wiki/' + quarter + '/' };
    } catch (err) { return { ok: false }; }
  });

  // Anime Garden / AniList：作品资料补全
  ipcMain.handle('ag:enrich', async (e, title, jpName) => {
    try { return await enrichTitle(title, jpName); }
    catch (err) { return { ok: false, error: String((err && err.message) || err) }; }
  });
  // 资源磁链：Anime Garden + 蜜柑计划 并行，合并去重
  ipcMain.handle('ag:resources', async (e, title, opts) => {
    try { return await searchResourcesAll(title, opts); }
    catch (err) { return { ok: false, error: String((err && err.message) || err), list: [], sources: [] }; }
  });
  // 单源搜索（保留，便于以后扩展）
  ipcMain.handle('mikan:search', async (e, title, opts) => {
    try { return await mikan.searchResource(title, opts || {}); }
    catch (err) { return { ok: false, error: String((err && err.message) || err), list: [], site: '' }; }
  });
  // 各数据源连通性检查
  ipcMain.handle('source:check', () => checkSources());


  // 到点提醒
  ipcMain.handle('notify:setSchedule', (e, payload) => {
    notifySchedule = Array.isArray(payload)
      ? { items: payload, todayTitles: [], dailySummary: false, summaryTime: '09:00' }
      : (payload && typeof payload === 'object')
        ? {
            items: Array.isArray(payload.items) ? payload.items : [],
            todayTitles: Array.isArray(payload.todayTitles) ? payload.todayTitles : [],
            dailySummary: payload.dailySummary === true,
            summaryTime: payload.summaryTime || '09:00'
          }
        : { items: [], todayTitles: [], dailySummary: false, summaryTime: '09:00' };
    tickNotify();
    return true;
  });
  ipcMain.handle('notify:setEnabled', (e, v) => setNotifyEnabled(v));
}

/* ---------------- 主进程自检（仅 TODO_SELFTEST=1 时运行） ---------------- */
function selfTest() {
  setTimeout(() => {
    const r = [];
    r.push('main=' + !!(mainWin && !mainWin.isDestroyed()));
    const w = showWidget();
    r.push('widget=' + !!(widgetWin && !widgetWin.isDestroyed()));
    r.push('widgetVisible=' + w.visible);
    r.push('tray=' + !!tray);
    r.push('autostart=' + isAutostartOn());
    r.push('launchPath=' + launchPath());
    r.push('opacity=' + ui.widget.opacity);
    // 开机自启往返测试：写入 → 读回 → 立即撤销
    try {
      setAutostart(true);
      const on1 = isAutostartOn();
      setAutostart(false);
      const on2 = isAutostartOn();
      r.push('autostartToggle=' + (on1 ? 'on' : 'FAIL') + '->' + (on2 ? 'FAIL' : 'off'));
    } catch (e) { r.push('autostartToggle=err:' + e.message); }
    try {
      dataStore.write({ tasks: [{ id: 'selftest' }], settings: {} });
      const back = dataStore.read();
      r.push('store=' + (back && back.tasks && back.tasks[0] && back.tasks[0].id === 'selftest' ? 'ok' : 'bad'));
    } catch (e) { r.push('store=' + e.message); }
    r.push('dataPath=' + dataStore.file);
    r.push('widgetBounds=' + JSON.stringify(ui.widget.bounds));

    // 新番表抓取自检（允许失败：记录结果，不影响其它检查）
    (async () => {
      try {
        const sr = await yuc.fetchSeason(yuc.quarterOf(new Date()), seasonCacheDir());
        if (sr.ok) {
          const n = (sr.html.match(/class="div_date"/g) || []).length;
          r.push('season=' + (sr.fromCache ? 'cache' : 'net') + ' quarter=' + sr.quarter + ' entries=' + n);
        } else {
          r.push('season=fail(' + sr.error + ')');
        }
      } catch (e) { r.push('season=err:' + e.message); }

      // Anime Garden：磁链搜索 + 资料补全（允许失败）
      try {
        const rs = await ag.searchResources('葬送的芙莉莲', { pageSize: 2 });
        r.push('agResources=' + rs.length + (rs[0] && rs[0].magnet ? '(magnet ok)' : ''));
      } catch (e) { r.push('agResources=err:' + e.message); }
      try {
        const en = await enrichTitle('葬送的芙莉莲', '葬送のフリーレン');
        r.push('enrich=' + (en.ok ? (en.source + ' ' + (en.activedAt || '-') + ' ep=' + (en.episodes || 0)) : ('fail ' + (en.error || ''))));
      } catch (e) { r.push('enrich=err:' + e.message); }
      try { r.push('proxy=' + (netproxy.proxyRules() || 'direct')); } catch (e) { r.push('proxy=err'); }
      try {
        const sc = await checkSources();
        r.push('sources=' + sc.list.map((x) => (x.name.split(/[（(]/)[0]) + ':' + (x.ok ? 'ok' : 'x')).join(','));
      } catch (e) { r.push('sources=err:' + e.message); }
      try { r.push('notify=' + (Notification.isSupported() ? 'supported' : 'unsupported') + '/enabled=' + notifyEnabled); }
      catch (e) { r.push('notify=err'); }
      // 每日汇总通知：只验证调度结构，不真的弹（时间设成 23:59）
      try {
        notifySchedule = { items: [], todayTitles: ['测试番剧A', '测试番剧B'], dailySummary: true, summaryTime: '23:59' };
        tickNotify();
        r.push('dailySummary=armed(' + notifySchedule.todayTitles.length + ')');
      } catch (e) { r.push('dailySummary=err:' + e.message); }

      // 截图，供人工确认窗口渲染效果
      try {
        await new Promise(res => setTimeout(res, 1500));
        const dir = app.getPath('userData');
        if (widgetWin && !widgetWin.isDestroyed()) {
          fs.writeFileSync(path.join(dir, 'shot-widget.png'), (await widgetWin.capturePage()).toPNG());
        }
        if (mainWin && !mainWin.isDestroyed()) {
          fs.writeFileSync(path.join(dir, 'shot-main.png'), (await mainWin.capturePage()).toPNG());
        }
        console.log('SELFTEST shots=ok');
      } catch (e) {
        console.log('SELFTEST shots=' + e.message);
      }
      finalize();
    })();

    function finalize() {
      const report = 'SELFTEST ' + r.join(' | ');
      console.log(report);
      // 部分环境下 stdout 抓不到（GUI 子系统），同时落一份文件便于核对
      try {
        fs.writeFileSync(path.join(app.getPath('userData'), 'selftest.txt'), report + '\n', 'utf8');
      } catch (e) { /* 忽略 */ }
      // 注意：自检跑在临时 userData 目录里，这里只清掉自检写入的测试数据，
      // 报告文件保留以便核对（整目录留给系统清理）。
      // 历史版本就是在这里写空了用户真实数据，现在已不可能触及。
      try {
        if (SELFTEST) {
          const tf = path.join(app.getPath('userData'), 'todos.json');
          if (fs.existsSync(tf)) fs.unlinkSync(tf);
        }
      } catch (e) { /* 忽略 */ }
      app.isQuitting = true;
      app.quit();
    }
  }, 4500);
}

/* ---------------- 生命周期 ---------------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else if (process.argv.includes('--quit')) {
  // 没有运行中的实例时，退出指令不创建窗口。
  app.quit();
} else {
  app.isQuitting = false;

  app.on('second-instance', (event, argv) => {
    // 用正常的 Electron 退出流程释放文件，供本地更新使用。
    if (Array.isArray(argv) && argv.includes('--quit')) {
      app.isQuitting = true;
      app.quit();
      return;
    }
    if (reopening) return;
    openMain();
  });

  app.on('before-quit', () => { app.isQuitting = true; });

  // 有托盘常驻，窗口全部关闭也不退出
  app.on('window-all-closed', () => { /* 保持后台运行 */ });
  app.on('activate', () => openMain());

  app.whenReady().then(() => {
    // 若环境里配了 HTTP(S)_PROXY，让主窗口加载封面时也走代理（Node 抓取侧由 netproxy 处理）
    const rules = netproxy.proxyRules();
    if (rules) {
      try { session.defaultSession.setProxy({ proxyRules: rules }); } catch (e) { /* 忽略 */ }
    }
    try{initPaths()}catch(e){require('./runtime').dialog.showErrorBox('无法安全启动',e.message);app.quit();return}
    screen.on('display-added', recoverWidgetBounds);
    screen.on('display-removed', recoverWidgetBounds);
    screen.on('display-metrics-changed', recoverWidgetBounds);
    registerIpc();
    createMain();
    createTray();
    try{
      const dir=path.join(USER_DATA_DIR,'logs');
      fs.mkdirSync(dir,{recursive:true});
      const file=path.join(dir,'app.log');
      const line=new Date().toISOString()+' [startup] '+app.getVersion()+' '+process.platform+'-'+process.arch+'\n';
      if((fs.statSync(file,{throwIfNoEntry:false})?.size||0)>131072)fs.writeFileSync(file,line);
      else fs.appendFileSync(file,line);
    }catch{}
    startNotifyScheduler();
    // 若随包安装了内置便携版 qBittorrent，且本机 qB Web UI 未在运行，则在后台静默拉起，并同步系统代理给 RSS（BT 保持直连）。
    if (!SELFTEST && !(process.env.ZFB_LITE_DATA || '').includes('ZFB-test-')) {
      (async () => {
        const logQb = msg => {
          try {
            const dir = path.join(USER_DATA_DIR, 'logs');
            fs.mkdirSync(dir, { recursive: true });
            fs.appendFileSync(path.join(dir, 'app.log'), new Date().toISOString() + ' [qb] ' + msg + '\n');
          } catch {}
        };
        try {
          const qbExe = path.resolve(__dirname, '..', '..', 'qBittorrent', 'qbittorrent.exe');
          if (!fs.existsSync(qbExe)) return;
          const endpoint = (dataStore.read()?.settings?.downloads?.qb) || 'http://127.0.0.1:8080';
          const u = new URL(endpoint.includes('://') ? endpoint : 'http://' + endpoint);
          if (!['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)) return;
          const cp = require('node:child_process');
          const alive = async () => {
            try {
              const r = await fetch(u.origin + '/api/v2/app/version', { signal: AbortSignal.timeout(1500) });
              return r.ok;
            } catch { return false; }
          };
          if (!(await alive())) {
            const child = cp.spawn(qbExe, ['--no-splash'], {
              cwd: path.dirname(qbExe),
              detached: true,
              stdio: 'ignore',
              windowsHide: false
            });
            child.unref();
            for (let i = 0; i < 15; i++) {
              await new Promise(res => setTimeout(res, 600));
              if (await alive()) break;
            }
          }
          if (!(await alive())) { logQb('WebUI unreachable after start'); return; }
          // 同步 Windows 系统代理（或环境变量代理）给内置 qB 的 RSS/常规请求（不代理 BT 流量，避免消耗梯子流量）
          let proxy = null;
          if (process.platform === 'win32') {
            try {
              const out = cp.execFileSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], { encoding: 'utf8', windowsHide: true, timeout: 2000 });
              const en = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out);
              const srvM = out.match(/ProxyServer\s+REG_SZ\s+(.+)/i);
              if (en && srvM) {
                let srv = srvM[1].trim();
                let type = 'HTTP';
                const hm = srv.match(/(?:^|;)https?=([^;]+)/i);
                const sm = srv.match(/(?:^|;)socks=([^;]+)/i);
                if (hm) srv = hm[1].trim();
                else if (sm) { srv = sm[1].trim(); type = 'SOCKS5'; }
                const sch = srv.match(/^(socks5h?|socks4|https?):\/\//i);
                if (sch && /^socks/i.test(sch[1])) type = 'SOCKS5';
                srv = srv.replace(/^[a-z0-9]+:\/\//i, '').replace(/\/+$/, '');
                const pm = srv.match(/^([^:;\s]+):(\d+)$/);
                if (pm) proxy = { type, ip: pm[1], port: Number(pm[2]) };
              }
            } catch (e) { logQb('reg query failed: ' + e.message); }
          }
          if (!proxy) {
            for (const val of [process.env.HTTPS_PROXY, process.env.HTTP_PROXY, process.env.ALL_PROXY]) {
              if (!val) continue;
              const type = /^socks/i.test(val.trim()) ? 'SOCKS5' : 'HTTP';
              const stripped = val.trim().replace(/^[a-z0-9]+:\/\//i, '').replace(/\/+$/, '');
              const pm = stripped.match(/^([^:/\s]+):(\d+)$/);
              if (pm) { proxy = { type, ip: pm[1], port: Number(pm[2]) }; break; }
            }
          }
          if (!proxy) { logQb('no active system/env proxy found'); return; }
          const body = new URLSearchParams({
            json: JSON.stringify({
              proxy_type: proxy.type,
              proxy_ip: proxy.ip,
              proxy_port: proxy.port,
              proxy_rss: true,
              proxy_misc: true,
              proxy_bittorrent: false,
              proxy_peer_connections: false,
              proxy_hostname_lookup: true
            })
          });
          const res = await fetch(u.origin + '/api/v2/app/setPreferences', { method: 'POST', body, signal: AbortSignal.timeout(2500) });
          logQb('proxy synced: ' + proxy.type + ' ' + proxy.ip + ':' + proxy.port + ' HTTP ' + res.status);
        } catch (e) { logQb('error: ' + e.message); }
      })();
    }
    // 上次退出时小组件是开着的，自动恢复显示
    if (ui.widget.visible) {
      createWidget();

    }
    if (process.env.TODO_SELFTEST === '1') selfTest();
  });
}
