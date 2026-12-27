(function () {
  "use strict";

  /* ============ 常量与工具（复用 Schedule 排期引擎） ============ */
  var KEY = 'localtodo.v1', SKEY = 'localtodo.settings.v1';
  var WD = Schedule.WD;
  var pad = Schedule.pad;
  var ymd = Schedule.ymd;
  var parseYmd = Schedule.parseYmd;
  var todayStr = Schedule.todayStr;
  var addDays = Schedule.addDays;
  var diffDays = Schedule.diffDays;
  var monStart = Schedule.monStart;

  if (typeof window.todayStr !== 'function') window.todayStr = todayStr;

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(id) { return document.getElementById(id); }
  function tagColor(t) {
    var h = 0;
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360;
    return 'hsl(' + h + ',62%,52%)';
  }

  /* ============ 存储与基础状态 ============ */
  var desktop = (window.desktop && window.desktop.isDesktop) ? window.desktop : null;
  var APP_VER = '3.1.1', APP_BY = 'by 风之语、有心';
  var APP_TAG = 'v' + APP_VER + ' ' + APP_BY;
  var tasks = [], settings = { theme: 'light' };
  var detectedPlayerPath = '';
  (function () {
    var d = { tzConvert: true, dailySummary: false, summaryTime: '09:00' };
    Object.keys(d).forEach(function (k) { if (typeof settings[k] === 'undefined') settings[k] = d[k]; });
  })();

  function dispTime(s) { return Schedule.dispTime(s, settings.tzConvert); }
  function localDateTime(dateStr, timeStr) { return Schedule.localDateTime(dateStr, timeStr, settings.tzConvert); }
  function sourceDay(t, date) { return Schedule.sourceDay(t, date, settings.tzConvert); }
  function isRep(t) { return Schedule.isRep(t); }
  function isDone(t, d) { return Schedule.isDone(t, d); }
  function mediaLastAirDate(t) { return Schedule.mediaLastAirDate(t); }
  function airingFinished(t) { return Schedule.airingFinished(t); }
  function occurrencesInRange(t, from, to) { return Schedule.occurrencesInRange(t, from, to); }
  function repText(r) { return Schedule.repText(r); }

  var storeOK = true, pendingReload = false;
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); } catch (e) { storeOK = false; }

  function loadLocal() {
    try {
      var raw = storeOK ? localStorage.getItem(KEY) : null;
      var t = raw ? JSON.parse(raw) : null;
      var s = storeOK ? localStorage.getItem(SKEY) : null;
      return { tasks: Array.isArray(t) ? t : null, settings: s ? JSON.parse(s) : null };
    } catch (e) { return { tasks: null, settings: null }; }
  }
  function applyData(d) {
    if (d && Array.isArray(d.tasks)) {
      tasks = d.tasks;
      if (d.settings && typeof d.settings === 'object') settings = Object.assign({ theme: 'light' }, d.settings);
    } else {
      tasks = desktop ? [] : seed();
      save();
    }
  }
  function save(forceBackup) {
    if (desktop) {
      return desktop.save({ tasks: tasks, settings: settings }, !!forceBackup)['catch'](function (e) {
        toast('保存失败：' + e.message);
      });
    }
    if (!storeOK) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(tasks));
      localStorage.setItem(SKEY, JSON.stringify(settings));
    } catch (e) { toast('保存失败：本地存储空间不足'); }
  }
  function reloadData() {
    if (!desktop) return;
    desktop.load().then(function (d) {
      if (d && Array.isArray(d.tasks)) {
        tasks = d.tasks;
        if (d.settings) settings = Object.assign({ theme: 'light' }, d.settings);
        applySettingsUI();
        applyTheme();
        if (normalizeTasks()) save();
        render();
      }
    });
  }
  function boot() {
    if (desktop) {
      desktop.load().then(function (d) { applyData(d); finishBoot(); })['catch'](function () {
        applyData(loadLocal());
        finishBoot();
      });
    } else {
      applyData(loadLocal());
      finishBoot();
    }
  }

  function seed() {
    var t = todayStr(), q = currentQuarter();
    function wk(w) {
      return { type: 'weekly', interval: 1, weekdays: [w], monthMode: 'day', monthDay: 1, ordinal: 1, weekday: 1, endMode: 'never', count: 10, until: '' };
    }
    var bili = function (k) { return 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(k); };
    var wd = parseYmd(t).getDay(), wd1 = (wd + 1) % 7, wd2 = (wd + 2) % 7;
    return [
      mk({
        title: '胆大党 第2期', kind: 'media', date: t, time: '23:00', repeat: wk(wd),
        media: { type: '动画', progress: 1, total: 12, unit: '话', status: 'watching', rating: 8.5, url: bili('胆大党'), startDate: addDays(t, -15), weeks: 1, airMode: 'weekly', quarter: q, src: '示例' }
      }),
      mk({
        title: '葬送的芙莉莲 第2期', kind: 'media', date: t, time: '22:00', repeat: wk(wd1),
        media: { type: '动画', progress: 1, total: 10, unit: '话', status: 'watching', rating: 9, url: bili('葬送的芙莉莲'), startDate: addDays(t, -20), weeks: 1, airMode: 'weekly', quarter: q, src: '示例' }
      }),
      mk({
        title: '海贼王', kind: 'media', date: t, repeat: wk(wd2),
        media: { type: '动画', progress: 1090, total: 0, unit: '话', status: 'watching', rating: 9.5, url: bili('海贼王'), startDate: '1999-10-20', weeks: 1, airMode: 'weekly', quarter: q, src: '示例' }
      }),
      mk({
        title: '孤独摇滚 第2期', kind: 'media', date: addDays(t, 3),
        media: { type: '动画', progress: 0, total: 0, unit: '话', status: 'plan', rating: 0, url: bili('孤独摇滚'), quarter: q, src: '示例' }
      }),
      mk({
        title: '我推的孩子 第3期', kind: 'media', date: t,
        media: { type: '动画', progress: 11, total: 11, unit: '话', status: 'done', rating: 9, url: bili('我推的孩子'), quarter: q, src: '示例' }
      })
    ];
  }
  function mk(o) {
    return Object.assign({
      id: uid(), title: '', notes: '', tags: [], date: todayStr(), time: '',
      repeat: { type: 'none', interval: 1, weekdays: [], monthMode: 'day', monthDay: 1, ordinal: 1, weekday: 1, endMode: 'never', count: 10, until: '' },
      done: false, doneDates: [], createdAt: Date.now(), updatedAt: Date.now(),
      hideInWidget: false,
      kind: 'media',
      media: { type: '动画', progress: 0, total: 0, unit: '话', status: 'watching', rating: 0, url: '', startDate: '', airMode: '', weeks: 1, pauseFrom: '', pauseTo: '', watchLog: [], quarter: '', src: '', jp: '' }
    }, o || {});
  }
  function mediaOf(t) {
    if (!t.media || typeof t.media !== 'object') t.media = {};
    var m = t.media;
    if (!m.type) m.type = '动画';
    if (typeof m.progress !== 'number') m.progress = 0;
    if (typeof m.total !== 'number') m.total = 0;
    m.unit = '话';
    if (!m.status) m.status = 'watching';
    if (typeof m.rating !== 'number') m.rating = 0;
    if (typeof m.url !== 'string') m.url = '';
    if (!m.startDate) m.startDate = '';
    if (!m.airMode) m.airMode = '';
    if (typeof m.weeks !== 'number' || m.weeks < 1) m.weeks = 1;
    if (!m.pauseFrom) m.pauseFrom = '';
    if (!m.pauseTo) m.pauseTo = '';
    if (!(m.watchLog instanceof Array)) m.watchLog = [];
    if (!m.quarter) m.quarter = '';
    if (!m.src) m.src = '';
    if (!m.jp) m.jp = '';
    if (typeof m.noRepeat !== 'boolean') m.noRepeat = false;
    if (typeof m.cover !== 'string') m.cover = '';
    return m;
  }

  var M_STATUS = { watching: '在追', plan: '想看', done: '已看完', dropped: '已弃番' };
  function statusBadge(status) {
    if (!Object.hasOwn(M_STATUS, status)) return '';
    return '<span class="lib-badge s-' + status + '">' + M_STATUS[status] + '</span>';
  }
  function progText(t) {
    var m = mediaOf(t);
    if (m.total > 0) return '第 ' + m.progress + ' / ' + m.total + ' ' + m.unit;
    return m.progress > 0 ? ('已看 ' + m.progress + ' ' + m.unit) : ('未开始 · ' + m.unit);
  }

  function getPlayerName() {
    var raw = String((settings.downloads && settings.downloads.player) || detectedPlayerPath || '').trim();
    if (!raw) return '弹弹play';
    var base = raw.split(/[\\/]/).pop().replace(/\.exe$/i, '');
    var low = base.toLowerCase();
    if (low.indexOf('dandanplay') >= 0) return '弹弹play';
    if (low.indexOf('potplayer') >= 0) return 'PotPlayer';
    if (low === 'mpv' || low.indexOf('mpvnet') >= 0) return 'mpv';
    if (low === 'vlc') return 'VLC';
    if (low.indexOf('mpc-hc') >= 0 || low.indexOf('mpc-be') >= 0 || low === 'mpc') return 'MPC';
    if (low === 'wmplayer') return '系统播放器';
    return base || '播放器';
  }

  /* ---- 本地封面缓存 ---- */
  var coverCacheMap = new Map(), coverCachePending = new Set();
  function queueCoverCache(url) {
    if (!url || !/^https?:/i.test(url) || !desktop || !desktop.cacheCover) return;
    if (coverCacheMap.has(url) || coverCachePending.has(url)) return;
    coverCachePending.add(url);
    Promise.resolve(desktop.cacheCover(url)).then(function (localUrl) {
      if (typeof localUrl === 'string' && localUrl) coverCacheMap.set(url, localUrl);
    })['catch'](function () { })['finally'](function () {
      coverCachePending.delete(url);
    });
  }
  window.__posterErr = function (img) {
    if (!img) return;
    var orig = img.getAttribute('data-orig-src') || '';
    if (!img.dataset.fb) {
      var cached = orig && coverCacheMap.get(orig);
      if (cached && img.getAttribute('src') !== cached) {
        img.dataset.fb = '1';
        img.src = cached;
        return;
      }
      if (orig && img.getAttribute('src') !== orig) {
        img.dataset.fb = '1';
        img.src = orig;
        return;
      }
    }
    img.remove();
  };

  /* ---- 开播日 → 按更新节奏推算更新进度 ---- */
  function premiereToDate(prem, quarter) {
    var m = /(\d{1,2})\s*\/\s*(\d{1,2})/.exec(prem || '');
    if (!m) return '';
    var mm = +m[1], dd = +m[2];
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
    var q = /^\d{6}$/.test(quarter || '') ? quarter : currentQuarter();
    var qy = +q.slice(0, 4), qm = +q.slice(4, 6);
    var y = qy;
    if (mm - qm > 6) y = qy - 1;
    if (qm - mm > 6) y = qy + 1;
    return y + '-' + pad(mm) + '-' + pad(dd);
  }
  function airedCount(t) { return countAiredEpisodes(t, settings.tzConvert); }
  function airLeft(t) {
    var m = mediaOf(t), n = airedCount(t);
    return { aired: n, left: Math.max(0, n - m.progress) };
  }
  function unwatchedList(list) {
    return (list || mediaTasks()).filter(function (t) {
      return mediaOf(t).status === 'watching' && airLeft(t).left > 0;
    });
  }
  function cadenceText(m) {
    if (m.noRepeat && !m.startDate) return '档期待定';
    var w = Math.max(1, m.weeks || 1);
    var s = w === 1 ? '每周一话' : ('每 ' + w + ' 周一话');
    if (m.pauseFrom && m.pauseTo) s += ' · 停更 ' + m.pauseFrom.slice(5) + '~' + m.pauseTo.slice(5);
    return s;
  }

  /* ---- 统一的「按周更新」循环构造 ---- */
  function weekdayFromDate(s) {
    if (!s) return -1;
    var d = parseYmd(s);
    return isNaN(d.getTime()) ? -1 : d.getDay();
  }
  var SEA_DEFAULT_WEEKS = 26;
  function buildWeeklyRepeat(weekday, total) {
    if (weekday < 0 || weekday > 6) weekday = new Date().getDay();
    var rep = { type: 'weekly', interval: 1, weekdays: [weekday], monthMode: 'day', monthDay: 1, ordinal: 1, weekday: 1, endMode: 'count', count: (total > 0) ? total : SEA_DEFAULT_WEEKS, until: '' };
    return rep;
  }
  function ensureWeeklyRepeat(t) {
    if (!isAnimeRecord(t)) return false;
    var m = mediaOf(t), r = t.repeat, changed = false;

    if (!r || r.type !== 'weekly') {
      var wd = -1;
      if (r && r.weekdays && r.weekdays.length) wd = r.weekdays[0];
      if (wd < 0) wd = weekdayFromDate(m.startDate);
      if (wd < 0) wd = weekdayFromDate(t.date);
      t.repeat = buildWeeklyRepeat(wd, m.total);
      r = t.repeat;
      if (m.startDate && m.startDate > todayStr()) t.date = m.startDate;
      else if (!t.date || t.date < todayStr()) t.date = nextDateFor(r.weekdays[0]);
      changed = true;
    }
    m.noRepeat = false;
    if (r.manualEnd && !r._autoClosed) return changed;

    var end = mediaLastAirDate(t);
    if (end && end < todayStr()) {
      if (r.endMode !== 'until' || r.until !== end) {
        r.endMode = 'until'; r.until = end; r._autoClosed = true; changed = true;
      }
    } else {
      var cap = (m.total > 0) ? m.total : SEA_DEFAULT_WEEKS;
      if (r.endMode !== 'count' || r.count !== cap || r.until) {
        r.endMode = 'count'; r.count = cap; r.until = ''; r._autoClosed = false; changed = true;
      }
    }
    if (changed) t.updatedAt = Date.now();
    return changed;
  }

  function lastOccurrenceOnOrBefore(t, ds) {
    var start = t.date || ds;
    if (start > ds) return '';
    var occ = occurrencesInRange(t, start, ds);
    return occ.length ? occ[occ.length - 1] : '';
  }
  function closeSeries(t) {
    if (!isAnimeRecord(t) || !isRep(t)) return false;
    var m = mediaOf(t);
    if (m.status !== 'done' && m.status !== 'dropped') return false;
    var r = t.repeat;
    if (r.endMode === 'until' && r.until) return false;
    var last = lastOccurrenceOnOrBefore(t, todayStr());
    if (!last) last = addDays(todayStr(), -1);
    r.endMode = 'until';
    r.until = last;
    r._autoClosed = true;
    t.updatedAt = Date.now();
    return true;
  }
  function normalizeTasks() {
    var changed = 0, today = todayStr();
    tasks.forEach(function (t) {
      if (!isAnimeRecord(t)) return;
      var m = mediaOf(t);
      if (m.total > 0 && m.progress >= m.total && m.status === 'watching') { m.status = 'done'; changed++; }
      if (m.status !== 'done' && m.status !== 'dropped' && isRep(t) && t.repeat.type === 'weekly' && !m.noRepeat && !t.repeat.manualEnd) {
        var end = mediaLastAirDate(t);
        if (end && today > end) {
          if (t.repeat.endMode !== 'until' || t.repeat.until !== end) {
            t.repeat.endMode = 'until'; t.repeat.until = end; t.repeat._autoClosed = true;
            t.updatedAt = Date.now(); changed++;
          }
        } else {
          var cap = (m.total > 0) ? m.total : SEA_DEFAULT_WEEKS;
          if (t.repeat.endMode !== 'count' || t.repeat.count !== cap || t.repeat.until) {
            t.repeat.endMode = 'count'; t.repeat.count = cap; t.repeat.until = ''; t.repeat._autoClosed = false;
            t.updatedAt = Date.now(); changed++;
          }
        }
      }
      if (m.airMode === 'web' && !m.noRepeat && isRep(t) === false && m.status !== 'dropped' && ensureWeeklyRepeat(t)) changed++;
      if ((m.status === 'done' || m.status === 'dropped') && closeSeries(t)) changed++;
    });
    return changed;
  }

  function statusOf(t) {
    var today = todayStr();
    if (isRep(t)) {
      var td = occurrencesInRange(t, today, today);
      if (td.length) return isDone(t, today) ? { state: 'done', date: today } : { state: 'todo', date: today };
      var fut = occurrencesInRange(t, addDays(today, 1), addDays(today, 730)).filter(function (d) { return !isDone(t, d); });
      if (fut.length) return { state: 'todo', date: fut[0] };
      var dd = (t.doneDates || []).slice().sort();
      return { state: 'done', date: dd.length ? dd[dd.length - 1] : t.date, ended: true };
    }
    if (t.done) return { state: 'done', date: t.date };
    return { state: 'todo', date: t.date, overdue: t.date < today };
  }

  /* ============ 视图状态与筛选 ============ */
  var state = { view: 'anime', _d: todayStr() };
  var quickScope = '', filterTimer;
  var quickNames = { watching: '在追', backlog: '待补', ready: '待观看', missing: '待下载' };
  var quickIcons = {
    watching: 'M6 3h12v18l-6-4-6 4Z',
    backlog: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    ready: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M10 9l5 3-5 3Z',
    missing: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'
  };
  function setWeekCollapsed(collapsed) {
    $('wkGrid').hidden = collapsed;
    $('weekToggle').setAttribute('aria-expanded', String(!collapsed));
  }
  $('weekToggle').addEventListener('click', function () {
    setWeekCollapsed(!$('wkGrid').hidden);
    rememberFilters();
  });
  var libQuarter = '';
  var libStatus = '';
  var libSort = 'default';
  var seaSort = 'day', seaDirection = 'asc';
  var viewFilters = { anime: '' }, selectedTag = null;
  var editing = null;

  function rememberFilters() {
    try {
      localStorage.setItem('viewFilters', JSON.stringify({
        q: viewFilters.anime,
        quarter: libQuarter,
        status: libStatus,
        sort: libSort,
        season: sea.q,
        hide: sea.hideAdded,
        seaWeekday: sea.weekday,
        weekCollapsed: $('wkGrid').hidden,
        scope: quickScope
      }));
      clearTimeout(filterTimer);
      filterTimer = setTimeout(function () { shelf?.savePrefs(); }, 600);
    } catch { }
  }
  function loadFilters() {
    try {
      var f = JSON.parse(localStorage.getItem('viewFilters') || '{}');
      $('q').value = viewFilters.anime = typeof f.q === 'string' ? f.q : '';
      $('seaQ').value = sea.q = typeof f.season === 'string' ? f.season : '';
      $('libQuarter').value = libQuarter = ['cur', 'prev', 'old'].includes(f.quarter) ? f.quarter : '';
      $('libStatus').value = libStatus = ['watching', 'plan', 'done', 'dropped'].includes(f.status) ? f.status : '';
      $('libSort').value = libSort = ['default', 'air', 'recent', 'rating'].includes(f.sort) ? f.sort : 'default';
      $('seaWeekday').value = sea.weekday = ['0', '1', '2', '3', '4', '5', '6', '7', '-1'].includes(String(f.seaWeekday ?? '')) ? String(f.seaWeekday) : '';
      $('seaHideAdded').checked = sea.hideAdded = !!f.hide;
      setWeekCollapsed(!!f.weekCollapsed);
      quickScope = Object.hasOwn(quickNames, f.scope) && (shelf || ['watching', 'backlog'].includes(f.scope)) ? f.scope : '';
    } catch { }
  }
  function quickMatch(t, scope) {
    if (!scope) return true;
    if (t.media.status !== 'watching') return false;
    if (scope === 'backlog') return airLeft(t).left > 0;
    return scope === 'watching' || shelf?.nextState(t)[scope];
  }
  function filterLibrary(scope, reset) {
    quickScope = quickScope === scope ? '' : scope;
    if (quickScope || reset) {
      $('q').value = viewFilters.anime = '';
      $('libQuarter').value = libQuarter = '';
      $('libStatus').value = libStatus = '';
    }
    state.view = 'anime';
    rememberFilters();
    render();
    $('q').focus({ preventScroll: true });
    $('animeToolbar').scrollIntoView({ block: 'start' });
  }

  function searchKey(value) {
    var raw = String(value || '').normalize('NFKC').toLowerCase().trim();
    return raw.replace(/[\p{P}\s]/gu, '') || raw;
  }
  function matchesTitle(t, query) {
    if (!query) return true;
    var m = t.media;
    return searchKey(t.title).includes(query) || searchKey(m.jp).includes(query) ||
      (Array.isArray(m.aliases) && m.aliases.some(function (alias) { return searchKey(alias).includes(query); }));
  }
  var filterInputs = { anime: 'q', season: 'seaQ' };
  var filterResults = { season: 'seaResult' };
  function updateFilterClear(view) {
    var input = $(filterInputs[view]), clear = $(filterInputs[view] + 'Clear');
    if (clear && input) clear.classList.toggle('hidden', !input.value.length);
  }
  function updateFilterResult(view, matched, total, unit) {
    var result = $(filterResults[view]);
    if (result) result.textContent = '匹配 ' + matched + ' / ' + total + ' ' + unit;
    updateFilterClear(view);
  }
  function clearViewFilter(id) {
    var input = $(id); if (!input) return;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  }
  function currentFilterInput() { return filterInputs[state.view] ? $(filterInputs[state.view]) : null; }
  function searchOverlayOpen() {
    return decision.open || $('sidebar').classList.contains('show') || ['setModal', 'resModal', 'addModal', 'drawer'].some(function (id) {
      return $(id) && !$(id).classList.contains('hidden');
    });
  }

  /* ============ 渲染 ============ */
  function render(libraryCurrent) {
    if (shelf && libraryCurrent !== true) shelf.update();
    renderSidebar();
    var week = weekSchedule();
    if (state.view === 'anime') renderAnime(week);
    else if (state.view === 'season') renderSeason();
    else if (state.view === 'tags') renderTagPage();
    $('animeView').classList.toggle('hidden', state.view !== 'anime');
    $('seasonView').classList.toggle('hidden', state.view !== 'season');
    $('tagsView').classList.toggle('hidden', state.view !== 'tags');
    var tb = document.querySelectorAll('.tab');
    for (var i = 0; i < tb.length; i++) {
      var tab = tb[i];
      var active = tab.dataset.view === state.view;
      tab.classList.toggle('on', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
    renderStats(week);
    pushNotifySchedule();
  }

  function renderSidebar() {
    var warning = $('storageWarning');
    warning.classList.toggle('hidden', storeOK || !!desktop);
    warning.textContent = '当前环境无法写入本地存储，请每次退出前导出备份。';
  }

  /* ---- 标签子页面 ---- */
  function allTagsWithCount() {
    var map = Object.create(null);
    mediaTasks().forEach(function (t) {
      (t.tags || []).forEach(function (x) { if (x) map[x] = (map[x] || 0) + 1; });
    });
    return Object.keys(map).map(function (k) { return { tag: k, n: map[k] }; })
      .sort(function (a, b) { return b.n - a.n || (a.tag < b.tag ? -1 : 1); });
  }
  function tagWorks(tag) {
    var w = { watching: 0, plan: 1, done: 2, dropped: 3 };
    return mediaTasks().filter(function (t) { return (t.tags || []).indexOf(tag) >= 0; })
      .sort(function (a, b) { return (w[mediaOf(a).status] || 9) - (w[mediaOf(b).status] || 9); });
  }
  function posterContent(title, url, cacheLocal) {
    var initial = (String(title || '').match(/[\p{L}\p{N}]/u) || [])[0] || '番';
    var tones = ['#32b9b2', '#e7a46a', '#73a9ec', '#cc88c6', '#a598f2', '#5fb994'];
    var tone = tones[initial.codePointAt(0) % tones.length];
    var src = url || '';
    if (src && cacheLocal) {
      queueCoverCache(src);
      src = coverCacheMap.get(src) || src;
    }
    return '<span aria-hidden="true" class="poster-initial" style="--tone:' + tone + '">' + esc(initial) + '</span>' +
      (src ? '<img loading="lazy" referrerpolicy="no-referrer" src="' + esc(src) + '" data-orig-src="' + esc(url || '') + '" alt="" onerror="window.__posterErr(this)">' : '');
  }
  function libraryProgress(m, aired) {
    var base = m.total || aired || 1;
    var pct = function (n) { return Math.min(100, Math.round(n / base * 100)); };
    return '<div class="lib-info"><b>已看 ' + m.progress + '</b>' +
      (aired > 0 && m.status === 'watching' ? '<span>更至 ' + aired + '</span>' : '') +
      (m.total > 0 ? '<span>共 ' + m.total + ' ' + esc(m.unit) + '</span>' : '') + '</div>' +
      '<div class="lib-prog"><div class="bar-aired" style="width:' + pct(aired) + '%"></div>' +
      '<div class="bar-seen" style="width:' + pct(m.progress) + '%"></div></div>';
  }
  function tagWorkCard(t) {
    var m = mediaOf(t), lf = airLeft(t);
    var note = m.status !== 'watching' ? '' : lf.left > 0 ? '待补 ' + lf.left + ' 话' : nextUpdateText(t) || '已追平';
    return '<button class="tag-card" data-act="open" data-id="' + esc(t.id) + '" title="' + esc(t.title) + '">' +
      '<span class="lib-cover">' + posterContent(t.title, m.cover, true) + '</span>' +
      '<div class="lib-main"><span class="lib-title">' + esc(t.title || '(未命名)') + '</span>' +
      libraryProgress(m, lf.aired) + '<div class="lib-state"><span class="schedule">' + note + '</span>' + statusBadge(m.status) + '</div></div></button>';
  }
  function renderTagPage() {
    var cloud = $('tagCloud'), groups = $('tagGroups');
    if (!cloud || !groups) return;
    var list = allTagsWithCount();
    $('tagSelectionClear').classList.toggle('hidden', !selectedTag);
    var h = '';
    list.forEach(function (x) {
      h += '<button class="tagchip' + (selectedTag === x.tag ? ' on' : '') + '" data-tag="' + esc(x.tag) + '" aria-pressed="' + (selectedTag === x.tag) + '">' +
        '<span class="dot" style="background:' + tagColor(x.tag) + '"></span>' + esc(x.tag) +
        '<span class="cnt">' + x.n + '</span></button>';
    });
    cloud.innerHTML = h || '<div class="hint">还没有标签。</div>';
    var show = selectedTag ? list.filter(function (x) { return x.tag === selectedTag; }) : list;
    var gh = '';
    show.forEach(function (x) {
      var ws = tagWorks(x.tag);
      gh += '<div class="tag-group"><div class="tag-group-h">' +
        '<span class="dot" style="background:' + tagColor(x.tag) + '"></span><b>' + esc(x.tag) + '</b>' +
        '<span class="n">' + ws.length + ' 部</span>' +
        '</div><div class="tag-works">' +
        (ws.length ? ws.map(tagWorkCard).join('') : '<div class="hint">这个标签下还没有番剧。</div>') +
        '</div></div>';
    });
    groups.innerHTML = gh || (list.length
      ? '<div class="empty"><div class="big">这个标签下还没有番剧</div>可清除标签选择。</div>'
      : '<div class="empty"><div class="big">还没有标签</div>从新番表加入番剧时，题材会自动变成标签；也可以在编辑面板手动填。</div>');
  }

  /* ============ 追更视图 ============ */
  function mediaTasks() { return tasks.filter(isAnimeRecord); }
  function findAnime(id) { return tasks.find(function (t) { return t.id === id && isAnimeRecord(t); }); }
  function libraryTasks() {
    var query = searchKey(viewFilters.anime);
    return mediaTasks().filter(function (t) {
      if (libStatus && mediaOf(t).status !== libStatus) return false;
      return quickMatch(t, quickScope) && matchesTitle(t, query) && matchQuarter(mediaOf(t).quarter, libQuarter);
    });
  }

  function weekSchedule() {
    var days = Array.from({ length: 7 }, function () { return []; });
    var monday = monStart(todayStr());
    mediaTasks().forEach(function (t) {
      if (t.media.status !== 'watching' || !isRep(t) || !t.date) return;
      var start = sourceDay(t, monday);
      occurrencesInRange(t, start, addDays(start, 6)).forEach(function (date) {
        days[(diffDays(start, date) + 1) % 7].push(t);
      });
    });
    days.forEach(function (items) {
      items.sort(function (a, b) { return (dispTime(a.time) || '99:99').localeCompare(dispTime(b.time) || '99:99'); });
    });
    return days;
  }
  function airsOn(t, date) {
    var source = sourceDay(t, date);
    return isRep(t) && occurrencesInRange(t, source, source).length > 0;
  }
  function nextAirDate(t) {
    var ds = todayStr();
    var occ = occurrencesInRange(t, addDays(ds, -1), addDays(ds, 40));
    var offset = t.media && t.media.airDayOffset === 1 ? 1 : 0;
    var now = new Date(), clock = pad(now.getHours()) + ':' + pad(now.getMinutes());
    return occ.map(function (d) {
      d = addDays(d, offset);
      return t.time && settings.tzConvert !== false ? localDateTime(d, t.time).date : d;
    }).find(function (d) { return d > ds || (d === ds && (!t.time || dispTime(t.time) > clock)); }) || '';
  }
  function nextUpdateText(t) {
    var next = nextAirDate(t);
    if (!next) return '';
    var diff = diffDays(todayStr(), next);
    var lbl = diff === 0 ? '今天' : (diff === 1 ? '明天' : (diff + ' 天后'));
    var tm = t.time ? (' ' + esc(dispTime(t.time))) : '';
    return '<span class="chip-next">' + lbl + tm + ' 更新</span>';
  }

  function renderAnime(week) {
    var today = todayStr(), td = parseYmd(today).getDay();
    var list = mediaTasks();
    var todayCnt = week[td].length;
    var un = unwatchedList(list);
    updateFilterClear('anime');
    $('quickClear').classList.toggle('hidden', !quickScope);
    $('quickClear').textContent = (quickNames[quickScope] || '') + ' ×';
    $('wkSub').textContent = todayCnt ? '今天 ' + todayCnt + ' 部更新' : '今天暂无更新';
    var issues = shelf?.alerts() || 0;
    var eps = un.reduce(function (n, t) { return n + airLeft(t).left; }, 0);
    $('airNotice').innerHTML = (eps ? '<button class="backlog" data-act="quick" data-scope="backlog" aria-pressed="' + (quickScope === 'backlog') + '">' + un.length + ' 部待补 · ' + eps + ' 话 ›</button>' : '') +
      (issues ? '<button class="btn" data-report>RSS 待核对 · ' + issues + ' ›</button>' : '');

    var order = [1, 2, 3, 4, 5, 6, 0];
    var monday = parseYmd(monStart(today));
    var h = '';
    order.forEach(function (w) {
      var off = (w + 6) % 7;
      var cellDate = ymd(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + off));
      var isToday = (w === td);
      var items = week[w];
      h += '<div class="wk-col' + (isToday ? ' today' : '') + (items.length ? '' : ' quiet') + '">';
      var date = parseYmd(cellDate);
      h += '<div class="wd"><span>' + (isToday ? '今天' : WD[w]) + '</span><span>' + (date.getMonth() + 1) + '/' + date.getDate() + '</span></div>';
      if (!items.length) h += '<div class="wk-empty" aria-label="没有更新">—</div>';
      items.forEach(function (t) {
        var left = airLeft(t).left, title = esc(t.title);
        var time = t.time ? esc(dispTime(t.time)) : '待定';
        var ready = !!shelf?.nextState(t)?.ready;
        var tip = title + ' · ' + time + ' · ' + esc(progText(t)) + (ready ? ' · 本地已就绪' : '');
        h += '<button type="button" class="wk-item' + (ready ? ' is-ready' : '') + '" data-act="open" data-id="' + esc(t.id) + '" data-date="' + cellDate + '" title="' + tip + '">' +
          '<span class="t">' + title + '</span><span class="m"><span>' + time + '</span>' +
          (left > 0 ? '<b>差 ' + left + ' 话</b>' : isDone(t, sourceDay(t, cellDate)) ? '<b class="seen">已看</b>' : '') + '</span></button>';
      });
      h += '</div>';
    });
    $('wkGrid').innerHTML = h;

    renderCards();
  }

  function sortLibraryList(list) {
    var order = { watching: 0, plan: 1, done: 2, dropped: 3 };
    // 排期计算只做一次，避免比较器在大库中反复展开循环日期。
    return list.map(function (t) {
      var m = mediaOf(t);
      var row = { task: t, status: order[m.status] ?? 9, rating: m.rating };
      if (libSort === 'air') {
        row.date = m.status === 'watching' ? nextAirDate(t) : '';
        row.time = dispTime(t.time) || '99:99';
      } else if (libSort === 'recent') {
        row.last = String(m.watchLog.at(-1)?.at || '');
      } else if (libSort === 'default') {
        row.left = airLeft(t).left;
      }
      return row;
    }).sort(function (a, b) {
      if (libSort === 'air') {
        if (a.date && b.date) return a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
        return Number(!!b.date) - Number(!!a.date) || a.status - b.status;
      }
      if (libSort === 'recent') return b.last.localeCompare(a.last) || (b.task.updatedAt || 0) - (a.task.updatedAt || 0);
      if (libSort === 'rating') return b.rating - a.rating || a.status - b.status;
      return a.status - b.status || b.left - a.left || b.rating - a.rating;
    }).map(function (row) { return row.task; });
  }

  function renderCards() {
    var lib = sortLibraryList(libraryTasks());
    var lh = '';
    var total = mediaTasks().length;
    $('libCount').textContent = (lib.length === total ? total : lib.length + ' / ' + total) + ' 部';
    if (!lib.length) {
      lh = total
        ? '<div class="empty"><div class="big">没有匹配的番剧</div><button class="btn" data-act="resetLibrary">清除全部筛选</button></div>'
        : '<div class="empty"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="5" width="33" height="38" rx="4"/><path d="M14 5v38M23 16l11 8-11 8Z"/></svg><div class="big">还没有追更的番剧</div><div class="row" style="justify-content:center;margin-top:8px"><button class="btn primary" data-act="openAddModal">＋ 添加番剧</button><button class="btn" data-view="season">去新番表选番</button></div></div>';
    } else {
      lh += '<div class="lib">';
      lib.forEach(function (t, index) {
        var m = mediaOf(t), lf = airLeft(t);
        var cover = posterContent(t.title, m.cover, true);
        var id = esc(t.id), title = esc(t.title || '(未命名)'), watching = m.status === 'watching';
        var schedule = !watching ? '' : airingFinished(t) ? '已播完' :
          m.pauseFrom && m.pauseTo && m.pauseFrom <= todayStr() && todayStr() <= m.pauseTo ? '停更至 ' + esc(m.pauseTo.slice(5)) : (nextUpdateText(t) || esc(cadenceText(m)));
        var actions = shelf ? shelf.buttons(t) : '';
        var menu = 'libMenu' + index;
        lh += '<div class="lib-card">' +
          '<button class="lib-cover" data-act="open" data-id="' + id + '" aria-label="编辑 ' + title + '" tabindex="-1">' + cover + '</button>' +
          '<div class="lib-main">' +
            '<button class="lib-title" data-act="open" data-id="' + id + '" title="' + title + '">' + title + '</button>' +
            '<div class="lib-state" data-job="' + id + '">' + (shelf ? shelf.downloadLine(t.id) : '') + '<span class="schedule">' + schedule + '</span>' + (watching && schedule ? '' : statusBadge(m.status)) + '</div>' +
            libraryProgress(m, lf.aired) +
          '</div>' +
          '<div class="lib-actions">' + actions +
            (!actions ? '<button class="btn" data-act="findRes" data-title="' + title + '">找资源</button>' : '') +
            '<button class="btn ghost more" style="anchor-name:--' + menu + '" popovertarget="' + menu + '" aria-label="' + title + ' 更多操作" title="更多操作">⋯</button>' +
            '<div class="menu" style="position-anchor:--' + menu + '" popover id="' + menu + '">' +
              (m.total > 0 && m.progress >= m.total ? '' : '<button data-act="plus" data-id="' + id + '">看完一' + esc(m.unit) + '（+1）</button>') +
              (lf.left > 1 ? '<button data-act="catchUp" data-id="' + id + '">全部标为已看（+' + lf.left + '）</button>' : '') +
              '<button data-act="open" data-id="' + id + '">编辑番剧</button>' +
              (actions ? '<button data-act="findRes" data-title="' + title + '">找资源</button>' : '') +
              '<button data-act="openExt" data-url="' + esc(biliSearchUrl(t.title || '')) + '">B 站搜索</button>' +
              (watching ? '<button class="danger" data-act="unsub" data-id="' + id + '">停止追更</button>'
                : '<button data-act="resub" data-id="' + id + '">继续追</button>') +
            '</div>' +
          '</div>' +
        '</div>';
      });
      lh += '</div>';
    }
    $('libBody').innerHTML = lh;
  }

  /* ---- 订阅后自动补齐资料（后台串行，持久化 aliases） ---- */
  function needsDetails(m) { return !m.startDate || !m.cover || !(m.total > 0); }
  function fillDetails(t, r) {
    if (!r?.ok || findAnime(t.id) !== t) return false;
    var m = mediaOf(t);
    var changed = false;
    if (r.episodes > 0 && !(m.total > 0)) { m.total = r.episodes; changed = true; }
    if (r.activedAt && !m.startDate) { m.startDate = r.activedAt; changed = true; }
    if (r.cover && !m.cover) { m.cover = r.cover; changed = true; }
    if (Array.isArray(r.aliases) && r.aliases.length) {
      var prev = Array.isArray(m.aliases) ? m.aliases : [];
      var merged = Array.from(new Set(prev.concat(r.aliases).map(function (s) { return String(s || '').trim(); }).filter(Boolean)));
      if (merged.length !== prev.length) { m.aliases = merged; changed = true; }
    }
    if (changed) {
      m.src = r.source || m.src;
      if (!m.noRepeat && t.repeat?.type === 'weekly') ensureWeeklyRepeat(t);
      t.updatedAt = Date.now();
    }
    return changed;
  }
  var enrichPages = new Map(), enrichQueue = [], enrichRunning = false, enrichSeen = {}, enrichDoneCount = 0;
  function queueEnrich(t) {
    if (!desktop || !desktop.enrichTitle) return;
    if (!t || !isAnimeRecord(t)) return;
    var m = mediaOf(t);
    if (!needsDetails(m)) return;
    if (enrichSeen[t.id]) return;
    enrichSeen[t.id] = 1;
    enrichQueue.push(t.id);
    runEnrichQueue();
  }
  function runEnrichQueue() {
    if (enrichRunning) return;
    enrichRunning = true;
    (function next() {
      if (!enrichQueue.length) {
        enrichPages.clear();
        enrichRunning = false;
        if (enrichDoneCount) {
          save(); render();
          toast('已自动补齐 ' + enrichDoneCount + ' 部番剧的资料');
          enrichDoneCount = 0;
        }
        return;
      }
      var id = enrichQueue.shift();
      var t = findAnime(id);
      if (!t) { setTimeout(next, 30); return; }
      lookupDetails(t, enrichPages).then(function (r) {
        if (fillDetails(t, r)) enrichDoneCount++;
      })['catch'](function () { })['then'](function () { setTimeout(next, 200); });
    })();
  }

  /* ---- 侧栏：追番概览 ---- */
  function renderStats(week) {
    var box = $('statBox'); if (!box) return;
    var list = mediaTasks();
    var watching = list.filter(function (t) { return mediaOf(t).status === 'watching'; });
    var counts = { watching: watching.length, backlog: unwatchedList(watching).length, ready: 0, missing: 0 };
    for (var i = 0; i < watching.length; i++) {
      var next = shelf?.nextState(watching[i]);
      if (next?.ready) counts.ready++;
      if (next?.missing) counts.missing++;
    }
    var td = new Date().getDay();
    var dist = week.map(function (items) { return items.length; });
    var maxd = Math.max.apply(null, dist.concat([1]));
    var h = '<div class="stat-grid">' + Object.keys(quickNames).map(function (scope) {
      var unknown = scope === 'missing' ? !shelf?.online() : scope === 'ready' && !shelf?.isReady();
      var reason = unknown ? (scope === 'missing' ? '等待本地库和 qB 连接' : '等待本地库扫描') : '筛选' + quickNames[scope] + '番剧';
      return '<button data-act="quick" data-scope="' + scope + '" aria-pressed="' + (quickScope === scope && state.view === 'anime') + '" title="' + reason + '" ' + (unknown ? 'disabled' : '') + '>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + quickIcons[scope] + '"/></svg>' +
        '<span>' + quickNames[scope] + '</span><b>' + (unknown ? '—' : counts[scope]) + '</b></button>';
    }).join('') + '</div>';
    if (!dist.some(Boolean)) { box.innerHTML = h; return; }
    h += '<div class="wk-card"><div class="side-title">本周分布</div><div class="wk-bars">';
    [1, 2, 3, 4, 5, 6, 0].forEach(function (w) {
      var n = dist[w];
      h += '<i class="' + (w === td && n > 0 ? 'on' : '') + '" style="height:' + Math.max(12, Math.round(n / maxd * 100)) + '%" title="' + WD[w] + ' ' + n + ' 部">' +
        (n > 0 ? '<b>' + n + '</b>' : '') + '</i>';
    });
    h += '</div><div class="wk-lab">';
    [1, 2, 3, 4, 5, 6, 0].forEach(function (w) { h += '<span class="' + (w === td ? 'on' : '') + '">' + WD[w].slice(1) + '</span>'; });
    h += '</div></div>';
    box.innerHTML = h;
  }

  function biliSearchUrl(k) { return 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(k || ''); }
  function matchQuarter(mq, f) {
    if (!f) return true;
    if (!mq) return false;
    var cur = quarterIdx(currentQuarter()), me = quarterIdx(mq);
    if (me < 0) return false;
    if (f === 'cur') return me === cur;
    if (f === 'prev') return me === cur - 1;
    if (f === 'old') return me < cur - 1;
    return true;
  }
  function quarterIdx(q) {
    if (!/^\d{6}$/.test(q || '')) return -1;
    var y = +q.slice(0, 4), m = +q.slice(4, 6), i = [1, 4, 7, 10].indexOf(m);
    return i < 0 ? -1 : y * 4 + i;
  }

  /* ---- 确认弹窗 ---- */
  var decision = $('decision');
  decision.addEventListener('keydown', function (e) { e.stopPropagation(); });
  function decide(title, message, action, alternative) {
    if (decision.open) return Promise.resolve('');
    $('decisionTitle').textContent = title;
    $('decisionBody').textContent = message;
    $('decisionOK').textContent = action;
    $('decisionAlt').classList.toggle('hidden', !alternative);
    $('decisionAlt').textContent = alternative || '';
    decision.returnValue = '';
    return new Promise(function (resolve) {
      decision.addEventListener('close', function () { resolve(decision.returnValue); }, { once: true });
      decision.showModal();
    });
  }

  function commitMedia(t, before, message) {
    t.updatedAt = Date.now();
    save(); render();
    if (!before) return;
    var stamp = t.updatedAt;
    toast(message, '撤销', function () {
      var index = tasks.indexOf(t);
      if (index < 0 || t.updatedAt !== stamp) { toast('记录已变化，无法撤销'); return; }
      before.updatedAt = Date.now();
      tasks[index] = before;
      save(); render(); shelf?.repaint();
      toast('已撤销');
    });
  }
  function unsubscribe(t) {
    if (mediaOf(t).status === 'dropped') return;
    var before = structuredClone(t);
    t.media.status = 'dropped';
    closeSeries(t);
    commitMedia(t, before, '已停止追更《' + t.title + '》，保留记录，qB 的 RSS 和下载不变');
  }
  function resubscribe(t) {
    var before = structuredClone(t);
    mediaOf(t).status = 'watching';
    if (!t.media.noRepeat) ensureWeeklyRepeat(t);
    commitMedia(t, before, '《' + t.title + '》已恢复追更');
  }
  function catchUp(id) {
    var t = findAnime(id);
    if (t) markThrough(id, airedCount(t), true);
  }
  function watchOne(id, automatic) {
    var t = findAnime(id);
    if (t) markThrough(id, mediaOf(t).progress + 1, false, !!automatic);
  }
  async function markThrough(id, target, ask, automatic) {
    var t = findAnime(id);
    if (!t) return false;
    var m = mediaOf(t), start = m.progress + 1;
    if (!Number.isInteger(target) || target < start || (m.total > 0 && target > m.total)) {
      toast('已看进度无需变更');
      return false;
    }
    var range = '第 ' + start + (target > start ? ' 至 ' + target : '') + ' ' + m.unit;
    if (!automatic && (ask || target > start)) {
      var ok = await decide('全部标为已看？', '《' + t.title + '》' + range + '将写入观看记录，不会下载文件。', '标为已看');
      if (ok !== 'ok') return false;
      if (!tasks.includes(t) || t.media !== m || m.progress !== start - 1) {
        toast('进度已变化，请重新选择');
        return false;
      }
    }
    var before = automatic ? null : structuredClone(t);
    for (var i = start; i <= target; i++) logWatch(t, i);
    m.progress = target;
    var ds = todayStr(), last = occurrencesInRange(t, addDays(ds, -30), ds).at(-1);
    if (last) {
      if (isRep(t)) {
        t.doneDates = t.doneDates || [];
        if (!t.doneDates.includes(last)) t.doneDates.push(last);
      } else t.done = true;
    }
    if (m.total > 0 && m.progress === m.total && m.status === 'watching') {
      m.status = 'done';
      closeSeries(t);
    }
    if (automatic) t.updatedAt = Date.now();
    else commitMedia(t, before, '《' + t.title + '》' + range + '已标为已看' + (m.status === 'done' ? ' · 全剧看完' : ''));
    return true;
  }
  function logWatch(t, ep) {
    var m = mediaOf(t);
    if (!(m.watchLog instanceof Array)) m.watchLog = [];
    var ds = todayStr();
    for (var i = 0; i < m.watchLog.length; i++) {
      if (m.watchLog[i].ep === ep && m.watchLog[i].at === ds) return;
    }
    m.watchLog.push({ ep: ep, at: ds });
    if (m.watchLog.length > 200) m.watchLog = m.watchLog.slice(-200);
  }

  function openUrl(url) {
    if (!url) return;
    if (desktop && desktop.openExternal) desktop.openExternal(url);
    else window.open(url, '_blank');
  }

  /* ============ 新番表（yuc.wiki） ============ */
  var SEA_KEY = 'localtodo.season.v1';
  var SEA_WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  var sea = { quarter: '', title: '', items: [], fetchedAt: 0, fromCache: false, source: '', loading: false, error: '', hideAdded: false, q: '', weekday: '' };

  function currentQuarter(d) {
    d = d || new Date();
    var qm = [1, 4, 7, 10][Math.floor(d.getMonth() / 3)];
    return String(d.getFullYear()) + pad(qm);
  }
  function quarterLabel(q) {
    var m = String(q || '').slice(4, 6);
    var map = { '01': '1月 · 冬', '04': '4月 · 春', '07': '7月 · 夏', '10': '10月 · 秋' };
    return String(q || '').slice(0, 4) + '年 ' + (map[m] || m + '月');
  }
  function shiftQuarter(q, n) {
    q = /^\d{6}$/.test(q || '') ? q : currentQuarter();
    var y = +q.slice(0, 4), m = +q.slice(4, 6);
    var idx = [1, 4, 7, 10].indexOf(m); if (idx < 0) idx = 0;
    var total = y * 4 + idx + n;
    var y2 = Math.floor(total / 4), i2 = ((total % 4) + 4) % 4;
    return String(y2) + pad([1, 4, 7, 10][i2]);
  }

  function nodeText(el) {
    if (!el) return '';
    var c = el.cloneNode(true);
    var brs = c.querySelectorAll('br');
    for (var i = 0; i < brs.length; i++) {
      var b = brs[i];
      if (b.parentNode) b.parentNode.replaceChild(document.createTextNode(' '), b);
    }
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function absUrl(u) {
    if (!u) return '';
    if (/^https?:/i.test(u)) return u;
    if (u.charAt(0) === '/') return 'http://yuc.wiki' + u;
    return u;
  }
  function normKey(s) {
    return String(s || '').replace(/\s+/g, '')
      .replace(/[\-–—·・:：!！?？。，,、'’"“”‘`()（）\[\]【】{}《》〈〉<>\/\\|+=＋&★☆〜~#]/g, '')
      .replace(/^新/, '').toLowerCase();
  }
  function normTime(s) {
    var m = /(\d{1,2})\s*[:：]\s*(\d{1,2})/.exec(String(s || ''));
    if (!m) return '';
    var h = +m[1], mi = +m[2];
    if (mi > 59) mi = 0;
    if (h >= 24 && h < 48) h -= 24;
    if (h > 23) h = h % 24;
    return pad(h) + ':' + pad(mi);
  }
  function airDayOffset(s) {
    var m = /(\d{1,2})\s*[:：]\s*\d{1,2}/.exec(String(s || ''));
    return m && +m[1] >= 24 && +m[1] < 48 ? 1 : 0;
  }
  function normEp(s) {
    s = String(s || '');
    var out = { total: 0, premiere: '' };
    var m = /(\d{1,4})\s*(?:话|集)/.exec(s);
    if (m) out.total = +m[1];
    var d = /(\d{1,2})\s*\/\s*(\d{1,2})/.exec(s);
    if (d) out.premiere = (+d[1]) + '/' + (+d[2]);
    return out;
  }
  var SEA_WDMAP = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0 };
  function parseWeekdayLabel(t) {
    var m = /(?:周|星期|礼拜)\s*([一二三四五六日天])/.exec(String(t || ''));
    if (m) return SEA_WDMAP[m[1]];
    if (/网络|其他/.test(String(t || ''))) return 7;
    return -1;
  }
  function nextDateFor(w) {
    var d = new Date();
    for (var i = 0; i < 8; i++) {
      var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
      if (x.getDay() === w) return ymd(x);
    }
    return todayStr();
  }

  function parseYuc(html) {
    var doc = new DOMParser().parseFromString(html || '', 'text/html');
    var res = { title: '', items: [] };
    var og = doc.querySelector('meta[property="og:title"]');
    if (og) res.title = og.getAttribute('content') || '';

    var detail = Object.create(null), detailByPoster = {}, tables = doc.querySelectorAll('table');
    for (var ti = 0; ti < tables.length; ti++) {
      var tb = tables[ti];
      var cnEl = tb.querySelector('.title_cn_r,.title_cn_r1,.title_cn_r2,.title_cn_r3,.title_cn_r4');
      if (!cnEl) continue;
      var links = [];
      var as = tb.querySelectorAll('.link_a_r a');
      for (var ai = 0; ai < as.length; ai++) {
        var href = as[ai].getAttribute('href') || '';
        if (href) links.push({ text: nodeText(as[ai]) || '链接', href: href });
      }
      var d = {
        title: nodeText(cnEl),
        jp: nodeText(tb.querySelector('.title_jp_r,.title_jp_r1,.title_jp_r2,.title_jp_r3')),
        tags: nodeText(tb.querySelector('.type_tag_r')),
        cast: nodeText(tb.querySelector('.cast_r')),
        broadcast: nodeText(tb.querySelector('.broadcast_r')),
        links: links
      };
      var k = normKey(d.title);
      if (k && !detail[k]) detail[k] = d;
      var imageBox = tb.parentElement && tb.parentElement.previousElementSibling;
      var detailImg = imageBox && imageBox.querySelector('img');
      var detailPoster = absUrl(detailImg ? (detailImg.getAttribute('data-src') || detailImg.getAttribute('src') || '') : '');
      d.poster = detailPoster;
      if (detailPoster) detailByPoster[detailPoster] = Object.prototype.hasOwnProperty.call(detailByPoster, detailPoster) ? null : d;
    }
    var dkeys = Object.keys(detail);

    var seq = doc.querySelectorAll('td.date2, div.div_date, div.div_date_');
    if (!seq.length) {
      res.items = dkeys.map(function (key, i) {
        var dd = detail[key], slot = dd.broadcast, ep = normEp(slot);
        return {
          id: 'd' + i, title: dd.title, jp: dd.jp, poster: dd.poster, tags: dd.tags, cast: dd.cast || '',
          links: dd.links, areas: [],
          weekday: parseWeekdayLabel(slot), time: normTime(slot), airDayOffset: airDayOffset(slot),
          premiere: ep.premiere, total: ep.total, broadcast: slot
        };
      });
      return res;
    }
    var curDay = -1;
    for (var si = 0; si < seq.length; si++) {
      var el = seq[si];
      if (el.classList.contains('date2')) { curDay = parseWeekdayLabel(el.textContent); continue; }
      if (curDay < 0) continue;
      var box = el.parentElement; if (!box) continue;
      var title = nodeText(box.querySelector('.date_title_,.date_title__'));
      if (!title) continue;
      var posterEl = el.querySelector('img');
      var poster = absUrl(posterEl ? (posterEl.getAttribute('data-src') || posterEl.getAttribute('src') || '') : '');
      var areas = [], seen = {};
      var la = box.querySelectorAll('tr.tr_area a, tr.tr_area_ex a');
      for (var li = 0; li < la.length; li++) {
        var href2 = la[li].getAttribute('href') || '';
        if (!href2 || seen[href2]) continue;
        seen[href2] = 1;
        areas.push({ label: nodeText(la[li].querySelector('.area')) || '平台', href: href2 });
      }
      var ep = normEp(nodeText(box.querySelector('.imgep,.imgep2,.pmex')));
      var slotRaw = nodeText(box.querySelector('.imgtext4,.imgtext5,.pmfs2'));
      if (!ep.premiere) {
        var e2 = normEp(slotRaw);
        if (e2.premiere) ep.premiere = e2.premiere;
        if (!ep.total) ep.total = e2.total;
      }
      var item = {
        id: 's' + si, weekday: curDay, title: title, poster: poster,
        time: normTime(slotRaw), airDayOffset: airDayOffset(slotRaw),
        total: ep.total, premiere: ep.premiere,
        areas: areas, jp: '', tags: '', cast: '', broadcast: '', links: []
      };
      var nk = normKey(title), dMatch = detail[nk] || (poster && detailByPoster[poster]);
      if (!dMatch) {
        for (var di = 0; di < dkeys.length; di++) {
          var kk = dkeys[di];
          if (kk.length >= 4 && nk.length >= 4 && (kk.indexOf(nk) >= 0 || nk.indexOf(kk) >= 0)) { dMatch = detail[kk]; break; }
        }
      }
      if (dMatch) {
        item.jp = dMatch.jp;
        item.tags = dMatch.tags;
        item.cast = dMatch.cast || '';
        item.links = dMatch.links || [];
        if (!item.total) item.total = normEp(dMatch.broadcast).total;
        if (!item.time && dMatch.broadcast) {
          var t2 = normTime(dMatch.broadcast);
          if (t2) { item.time = t2; item.airDayOffset = airDayOffset(dMatch.broadcast); }
        }
      }
      res.items.push(item);
    }
    return res;
  }

  window.__parseYuc = parseYuc;
  window.__airApi = {
    premiereToDate: premiereToDate, airedCount: airedCount, closeSeries: closeSeries,
    normalizeTasks: normalizeTasks, occurrencesInRange: occurrencesInRange, isRep: isRep,
    mediaLastAirDate: mediaLastAirDate, airingFinished: airingFinished,
    ensureWeeklyRepeat: ensureWeeklyRepeat, buildWeeklyRepeat: buildWeeklyRepeat,
    SEA_DEFAULT_WEEKS: SEA_DEFAULT_WEEKS, buildBackup: buildBackup, dispTime: dispTime,
    localDateTime: localDateTime, APP_TAG: APP_TAG, allTagsWithCount: allTagsWithCount
  };

  function saveSeasonCache() {
    if (!storeOK) return;
    try {
      localStorage.setItem(SEA_KEY, JSON.stringify({
        quarter: sea.quarter, title: sea.title, items: sea.items, fetchedAt: sea.fetchedAt, source: sea.source
      }));
    } catch (e) { }
  }
  function loadSeasonCache() {
    if (!storeOK) return null;
    try { var raw = localStorage.getItem(SEA_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }

  async function yucDetails(t, pages, online) {
    var m = t.media;
    var known = /^\d{4}(01|04|07|10)$/.test(m.quarter) ? m.quarter :
      /^\d{4}-\d{2}-\d{2}$/.test(m.startDate) ? currentQuarter(parseYmd(m.startDate)) : '';
    var quarters = known ? [known] : Array.from(new Set([currentQuarter(), sea.loadedQuarter, shiftQuarter(currentQuarter(), -1)].filter(Boolean)));
    async function page(q, refresh) {
      var key = q + (refresh ? 'live' : 'cache');
      if (!pages.has(key)) pages.set(key, (async function () {
        try {
          var r = refresh ? await desktop.fetchSeason(q) : await desktop.readSeasonCache(q);
          if (r?.ok) return parseYuc(r.html).items;
        } catch { }
        return [];
      })());
      return pages.get(key);
    }
    var name = canonical(t.title);
    if (!name) return null;
    function match(items, q) {
      var hits = items.filter(function (it) { return canonical(it.title) === name || (m.jp && it.jp && canonical(it.jp) === canonical(m.jp)); });
      if (hits.length !== 1) return null;
      var it = hits[0];
      return {
        ok: true, source: 'yuc.wiki', cover: it.poster || '', activedAt: premiereToDate(it.premiere, q),
        episodes: (!it.unit || ['话', '集'].includes(it.unit)) && it.total > 0 ? it.total : 0, jp: it.jp
      };
    }
    var hit, quarter;
    for (var i = 0; i < quarters.length; i++) {
      var q = quarters[i];
      hit = match(await page(q, false), q) || (sea.loadedQuarter === q && match(sea.items, q));
      if (hit) { quarter = q; break; }
    }
    if (online && desktop?.fetchSeason && (!hit || needsDetails({ cover: m.cover || hit.cover, startDate: m.startDate || hit.activedAt, total: m.total || hit.episodes }))) {
      var q2 = quarter || quarters[0];
      var fresh = match(await page(q2, true), q2);
      if (fresh) hit = Object.assign({}, fresh, { cover: fresh.cover || hit?.cover, activedAt: fresh.activedAt || hit?.activedAt, episodes: fresh.episodes || hit?.episodes });
    }
    return hit || null;
  }
  async function lookupDetails(t, pages, online) {
    pages = pages || new Map();
    if (typeof online === 'undefined') online = true;
    var title = t.title, m = t.media;
    var y = await yucDetails(t, pages, online);
    if (t.title !== title || findAnime(t.id) !== t) return null;
    if (!needsDetails({ cover: m.cover || y?.cover, startDate: m.startDate || y?.activedAt, total: m.total || y?.episodes })) return y;
    var other;
    try { other = await desktop.enrichTitle(title, m.jp || y?.jp || ''); } catch { }
    if (t.title !== title || findAnime(t.id) !== t) return null;
    if (!other?.ok) return y || other;
    if (!y) return other;
    return Object.assign({}, other, {
      scoreSource: other.source,
      cover: y.cover || other.cover,
      activedAt: y.activedAt || other.activedAt,
      episodes: y.episodes || other.episodes,
      source: (!m.cover && y.cover || !m.startDate && y.activedAt || !m.total && y.episodes) ? y.source : other.source
    });
  }
  async function fillCachedDetails() {
    var pages = new Map();
    var changed = false;
    var targets = mediaTasks().filter(function (t) { return needsDetails(t.media); });
    for (var i = 0; i < targets.length; i++) {
      var t = targets[i], title = t.title;
      var r = await yucDetails(t, pages, false);
      if (t.title === title && fillDetails(t, r)) changed = true;
    }
    if (changed) { save(); render(); }
  }
  function initSeason() {
    seaSort = ['day', 'ep', 'new'].indexOf(settings.seasonSort) >= 0 ? settings.seasonSort : 'day';
    seaDirection = settings.seasonDirection === 'desc' ? 'desc' : 'asc';
    $('seaSort').value = seaSort;
    $('seaDirection').value = seaDirection;
    sea.quarter = currentQuarter();
    var c = loadSeasonCache();
    if (c && c.items && c.items.length) {
      sea.quarter = /^\d{6}$/.test(c.quarter || '') ? c.quarter : sea.quarter;
      sea.loadedQuarter = sea.quarter;
      sea.title = c.title || '';
      sea.items = c.items;
      sea.items.forEach(function (it) { if (it.unit && it.unit !== '话' && it.unit !== '集') it.total = 0; });
      sea.fetchedAt = c.fetchedAt || 0;
      sea.source = c.source || '';
      sea.fromCache = true;
    }
    fillQuarterSelect();
    syncQuarterSelect();
    if (c && c.items && desktop && desktop.readSeasonCache && c.items.some(function (it) { return !Number.isInteger(it.airDayOffset); })) {
      var cachedQuarter = sea.quarter;
      desktop.readSeasonCache(cachedQuarter).then(function (r) {
        if (r && r.ok && sea.quarter === cachedQuarter && !sea.loading) applySeasonHtml(r.html, cachedQuarter, true, r.fetchedAt, r.url, '');
      })['catch'](function () { });
    }
  }

  /* ---- 季度下拉：从 2020 年 1 月起按年分组，向前翻页自动补齐 ---- */
  function fillQuarterSelect() {
    var sel = $('seaQuarter'); if (!sel) return;
    var cur = currentQuarter();
    var endQ = shiftQuarter(cur, 4);
    var startYear = 2020;
    var endYear = +endQ.slice(0, 4);
    var endMonth = +endQ.slice(4, 6);
    var months = [1, 4, 7, 10];
    var h = '';
    for (var y = startYear; y <= endYear; y++) {
      var opts = '';
      for (var i = 0; i < months.length; i++) {
        var m = months[i];
        if (y === endYear && m > endMonth) break;
        var q = String(y) + pad(m);
        opts += '<option value="' + q + '">' + quarterLabel(q) + (q === cur ? '（当季）' : '') + '</option>';
      }
      if (opts) h += '<optgroup label="' + y + '年">' + opts + '</optgroup>';
    }
    sel.innerHTML = h;
  }
  function ensureQuarterOption(sel, q) {
    if (!sel || !/^\d{6}$/.test(q)) return;
    if (sel.querySelector('option[value="' + q + '"]')) return;
    var year = q.slice(0, 4);
    var cur = currentQuarter();
    var opt = document.createElement('option');
    opt.value = q;
    opt.textContent = quarterLabel(q) + (q === cur ? '（当季）' : '');
    var group = sel.querySelector('optgroup[label="' + year + '年"]');
    if (!group) {
      group = document.createElement('optgroup');
      group.label = year + '年';
      var groups = Array.from(sel.querySelectorAll('optgroup'));
      var before = groups.find(function (g) { return parseInt(g.label, 10) > parseInt(year, 10); });
      if (before) sel.insertBefore(group, before);
      else sel.appendChild(group);
    }
    var opts = Array.from(group.querySelectorAll('option'));
    var beforeOpt = opts.find(function (o) { return o.value > q; });
    if (beforeOpt) group.insertBefore(opt, beforeOpt);
    else group.appendChild(opt);
  }
  function syncQuarterSelect() {
    var sel = $('seaQuarter');
    if (!sel) return;
    var q = sea.quarter || currentQuarter();
    ensureQuarterOption(sel, q);
    if (sel.value !== q) sel.value = q;
  }

  function applySeasonHtml(html, q, fromCache, fetchedAt, url, err) {
    var parsed;
    try { parsed = parseYuc(html); }
    catch (e) { sea.loading = false; sea.error = '解析失败：' + String(e && e.message || e); renderSeason(); return; }
    if (!parsed.items.length) { sea.loading = false; sea.error = '页面里没有解析到番剧，可能是站点改版了。'; renderSeason(); return; }
    sea.quarter = q; sea.loadedQuarter = q; sea.title = parsed.title || ''; sea.items = parsed.items;
    sea.fetchedAt = fetchedAt || Date.now(); sea.fromCache = !!fromCache;
    sea.source = url || ('http://yuc.wiki/' + q + '/');
    sea.error = err ? ('上次联网失败，已展示离线缓存（' + err + '）') : '';
    sea.loading = false;
    saveSeasonCache();
    fillCachedDetails();
    renderSeason();
  }
  var seasonRequest = 0;
  function loadSeason() {
    sea.quarter = sea.quarter || currentQuarter();
    var request = ++seasonRequest;
    if (sea.loadedQuarter !== sea.quarter) { sea.items = []; sea.fetchedAt = 0; }
    sea.loading = true; sea.error = ''; renderSeason();
    var q = sea.quarter;
    if (desktop && desktop.fetchSeason) {
      desktop.fetchSeason(q).then(function (r) {
        if (request !== seasonRequest) return;
        if (r && r.ok) applySeasonHtml(r.html, q, r.fromCache, r.fetchedAt, r.url, r.error);
        else { sea.loading = false; sea.error = (r && r.error) || '未知错误'; sea.items = sea.items || []; renderSeason(); }
      })['catch'](function (e) {
        if (request !== seasonRequest) return;
        sea.loading = false; sea.error = String(e && e.message || e); renderSeason();
      });
      return;
    }
    fetch('http://yuc.wiki/' + q + '/', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (html) {
      if (request !== seasonRequest) return;
      applySeasonHtml(html, q, false, Date.now(), 'http://yuc.wiki/' + q + '/', '');
    })['catch'](function (e) {
      if (request !== seasonRequest) return;
      sea.loading = false;
      sea.error = '浏览器版跨域受限（' + String(e && e.message || e) + '）：请在桌面版联网获取，或点「手动粘贴源码」。';
      renderSeason();
    });
  }

  function activeSubSet() {
    var m = Object.create(null);
    tasks.forEach(function (t) {
      if (!isAnimeRecord(t)) return;
      var st = mediaOf(t).status;
      if (st === 'watching' || st === 'plan') {
        m[canonical(t.title)] = 1;
        if (t.media.jp) m[canonical(t.media.jp)] = 1;
        if (Array.isArray(t.media.aliases)) {
          t.media.aliases.forEach(function (a) { if (a) m[canonical(a)] = 1; });
        }
      }
    });
    return m;
  }
  function findSeaItem(id) {
    for (var i = 0; i < sea.items.length; i++) if (sea.items[i].id === id) return sea.items[i];
    return null;
  }
  function seaCard(it, addedSet) {
    var added = !!addedSet[canonical(it.title)];
    var h = '<div class="sea-card">';
    h += '<div class="sea-poster">' + posterContent(it.title, it.poster, false) + '</div>';
    h += '<div class="sea-info">';
    h += '<div class="sea-title" title="' + esc(it.title) + '">' + esc(it.title) + '</div>';
    if (it.jp) h += '<div class="sea-jp" title="' + esc(it.jp) + '">' + esc(it.jp) + '</div>';
    if (it.cast) h += '<div class="sea-cast" title="CV：' + esc(it.cast) + '">CV：' + esc(it.cast) + '</div>';
    var meta = '';
    if (it.time) meta += '<span class="pill">' + esc(dispTime(it.time)) + '</span>';
    if (it.total > 0) meta += '<span class="pill">全 ' + it.total + '话</span>';
    if (it.tags) meta += '<span class="pill">' + esc(it.tags) + '</span>';
    var sd = premiereToDate(it.premiere, sea.quarter || currentQuarter());
    if (sd && it.weekday >= 0 && it.weekday <= 6) {
      var n = seasonAired(it, sea.quarter);
      if (n > 0) meta += '<span class="pill hot">已更新到第 ' + n + '话</span>';
      else meta += '<span class="pill">' + esc(it.premiere) + ' 开播</span>';
    } else if (sd) {
      meta += '<span class="pill">' + esc(it.premiere) + (it.weekday === 7 ? ' 起 · 网络放送' : ' 开播') + '</span>';
    }
    if (!it.time && !sd) meta += '<span class="pill">' + (it.weekday < 0 ? '档期待定' : '时间待定') + '</span>';
    h += '<div class="sea-meta">' + meta + '</div></div>';
    var menu = 'seasonMenu' + esc(it.id);
    h += '<div class="sea-acts">';
    if (added) h += '<span class="sea-added">✓ 在追</span>';
    else h += '<button class="btn primary" data-act="seaAdd" data-si="' + esc(it.id) + '">追番</button>';
    h += '<button class="btn" data-act="findRes" data-title="' + esc(it.title) + '">找资源</button>';
    var rss = shelf?.rssState(it.title) || '';
    var showRss = added || rss === '已订阅 RSS' || rss === 'RSS 读取异常';
    h += '<span class="rss-label">' + (showRss ? esc(rss) : '') + '</span>';
    h += '<button class="btn ghost more" aria-label="' + esc(it.title) + ' 更多操作" style="anchor-name:--' + menu + '" popovertarget="' + menu + '">⋯</button>' +
      '<div class="menu" id="' + menu + '" popover style="position-anchor:--' + menu + '">';
    (it.areas || []).concat(it.links || []).forEach(function (link) {
      h += '<button data-act="seaOpen" data-href="' + esc(link.href) + '">' + esc(link.label || link.text || '官网') + ' ↗</button>';
    });
    h += '<button data-act="seaOpen" data-href="' + esc(biliSearchUrl(it.title)) + '">B 站搜索 ↗</button>';
    if (added) h += '<button class="danger" data-act="seaUnsub" data-title="' + esc(it.title) + '">停止追更</button>';
    h += '</div></div></div>';
    return h;
  }
  function seaFiltered() {
    var added = activeSubSet(), out = [], query = searchKey(sea.q);
    sea.items.forEach(function (it) {
      if (sea.hideAdded && added[canonical(it.title)]) return;
      if (sea.weekday !== '' && String(it.weekday) !== String(sea.weekday)) return;
      if (query && ![it.title, it.jp, it.cast].some(function (field) { return searchKey(field).includes(query); })) return;
      out.push(it);
    });
    return out;
  }
  function seasonAired(it, q) {
    var sd = premiereToDate(it.premiere, q || currentQuarter());
    return sd ? airedCount({ time: it.time, media: { startDate: sd, total: it.total || 0, airDayOffset: it.airDayOffset } }) : 0;
  }
  function renderSeason() {
    var st = $('seaStatus'), grid = $('seaGrid');
    if (!st || !grid) return;
    var filtered = seaFiltered();
    updateFilterResult('season', filtered.length, sea.items.length, '部番剧');
    $('seaResult').hidden = !sea.q && !sea.hideAdded && sea.weekday === '';
    var refresh = document.querySelector('[data-act="seaLoad"]');
    refresh.disabled = sea.loading;
    refresh.textContent = sea.loading ? '刷新中…' : '刷新新番表';
    var subSet = activeSubSet();
    var joined = sea.items.filter(function (it) { return subSet[canonical(it.title)]; }).length;
    var stamp = sea.fetchedAt ? new Date(sea.fetchedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
    $('seaSub').textContent = 'yuc.wiki' + (sea.items.length ? ' · ' + sea.items.length + ' 部 · 已加入 ' + joined + ' 部' : '') +
      (stamp ? ' · ' + stamp + (sea.fromCache ? ' 缓存' : ' 更新') : '');
    st.textContent = sea.error || '';
    if (!sea.items.length) {
      grid.innerHTML = '<div class="empty">' + (sea.loading ? '正在加载新番表…' : '点击「刷新新番表」获取 ' + esc(quarterLabel(sea.quarter)) + ' 的番剧') + '</div>';
      return;
    }
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty"><div class="big">没有匹配的番剧</div>换个关键词、调整星期筛选，或取消「隐藏已加入」。</div>';
      return;
    }
    var q = sea.quarter || currentQuarter(), td = new Date().getDay(), h = '';
    var direction = seaDirection === 'desc' ? -1 : 1;
    if (seaSort !== 'day') {
      var flat = filtered.slice().sort(function (a, b) {
        if (seaSort === 'ep') return direction * (seasonAired(a, q) - seasonAired(b, q));
        var ad = premiereToDate(a.premiere, q) || '', bd = premiereToDate(b.premiere, q) || '';
        if (!ad || !bd) return ad ? -1 : bd ? 1 : 0;
        return direction * ad.localeCompare(bd);
      });
      h += '<div class="sea-day"><div class="sea-day-h"><span>' + (seaSort === 'ep' ? '按已更新话数' : '按开播日') + '</span>' +
        '<span class="n">' + flat.length + ' 部</span><span class="line"></span></div><div class="sea-cards">';
      flat.forEach(function (it) { h += seaCard(it, subSet); });
      h += '</div></div>';
      grid.innerHTML = h;
      return;
    }
    var order = direction < 0 ? [0, 6, 5, 4, 3, 2, 1, 7, -1] : [1, 2, 3, 4, 5, 6, 0, 7, -1];
    order.forEach(function (w) {
      var rows = filtered.filter(function (it) { return it.weekday === w; });
      if (direction < 0) rows.reverse();
      if (!rows.length) return;
      var isToday = (w === td && w <= 6);
      var label = w < 0 ? '档期待定' : w === 7 ? '网络放送' : SEA_WD[w];
      h += '<div class="sea-day"><div class="sea-day-h' + (isToday ? ' today' : '') + '">' +
        '<span>' + label + (isToday ? ' 今天' : '') + '</span><span class="n">' + rows.length + ' 部</span><span class="line"></span></div>';
      h += '<div class="sea-cards">';
      rows.forEach(function (it) { h += seaCard(it, subSet); });
      h += '</div></div>';
    });
    grid.innerHTML = h;
  }

  function addSeasonItem(it) {
    if (!it) return false;
    var nk0 = canonical(it.title);
    var q = sea.quarter || currentQuarter(), sd = premiereToDate(it.premiere, q);
    if (activeSubSet()[nk0]) return false;
    var old = null;
    tasks.forEach(function (x) { if (!old && isAnimeRecord(x) && canonical(x.title) === nk0) old = x; });
    if (old) {
      var om = mediaOf(old);
      om.status = 'watching';
      if (!om.startDate && sd) om.startDate = sd;
      if (!(om.total > 0) && it.total > 0) om.total = it.total;
      if (it.weekday >= 0) ensureWeeklyRepeat(old);
      old.updatedAt = Date.now();
      return old;
    }
    var w = (it.weekday >= 0 && it.weekday <= 6) ? it.weekday : null;
    var t = mk({ title: it.title, kind: 'media', time: it.time || '' });
    t.date = it.weekday < 0 ? sd : (w != null ? nextDateFor(w) : (sd || todayStr()));
    var m = mediaOf(t);
    m.type = '动画';
    m.total = it.total || 0; m.progress = 0; m.status = 'watching';
    m.startDate = sd;
    if (it.airDayOffset === 1) m.airDayOffset = 1;
    m.airMode = it.weekday < 0 ? '' : (w != null ? 'weekly' : 'web');
    m.quarter = q;
    m.src = 'yuc.wiki';
    m.jp = it.jp || '';
    m.cover = it.poster || '';
    m.url = (it.areas && it.areas[0] && it.areas[0].href) || (it.links && it.links[0] && it.links[0].href) || biliSearchUrl(it.title);
    if (it.weekday < 0) {
      m.noRepeat = true;
    } else {
      var wdRepeat = w != null ? w : weekdayFromDate(sd || t.date);
      t.repeat = buildWeeklyRepeat(wdRepeat, m.total);
      if (sd && sd > todayStr()) t.date = sd;
    }
    t.hideInWidget = (w == null) || !it.time;
    var notes = [];
    if (it.jp) notes.push('原名：' + it.jp);
    if (it.tags) notes.push('题材：' + it.tags);
    if (sd) notes.push('开播：' + sd + (w != null ? ('（' + SEA_WD[w] + '）') : it.weekday === 7 ? '（网络放送）' : ''));
    if (it.broadcast) notes.push('放送：' + it.broadcast);
    notes.push('来源：yuc.wiki ' + q);
    t.notes = notes.join('\n');
    if (it.tags) t.tags = String(it.tags).split(/[\/、,，]/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 4);
    tasks.unshift(t);
    return t;
  }

  /* ============ 添加番剧 Modal（Bangumi + AniList + 手动填写） ============ */
  var addFocus = null, addTab = 'bangumi', addSearchSeq = 0, addSearchItems = [], addLastQuery = '', addPrefillStart = '';
  function updateAddCoverPreview() {
    var box = $('addCoverPreview');
    if (!box) return;
    box.innerHTML = posterContent($('addTitle').value.trim() || '番', $('addCover').value.trim(), false);
  }
  function resetManualForm() {
    addPrefillStart = '';
    $('addTitle').value = '';
    $('addTotal').value = '';
    $('addProg').value = '0';
    $('addTags').value = '';
    $('addJp').value = '';
    $('addAliases').value = '';
    $('addCover').value = '';
    $('addUrl').value = '';
    $('addMoreDetails').open = false;
    $('addStatus').querySelectorAll('[data-add-st]').forEach(function (b) {
      var on = b.dataset.addSt === 'watching';
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    updateAddCoverPreview();
  }
  function setAddTab(tab) {
    addTab = (tab === 'manual' || tab === 'anilist') ? tab : 'bangumi';
    var isManual = addTab === 'manual';
    var isBgm = addTab === 'bangumi';
    $('addModeTabs').querySelectorAll('[data-add-tab]').forEach(function (b) {
      var on = b.dataset.addTab === addTab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('addSearchPanel').classList.toggle('hidden', isManual);
    $('addManualPanel').classList.toggle('hidden', !isManual);
    $('addManualSubmit').classList.toggle('hidden', !isManual);
    $('addBgmSort').classList.toggle('hidden', !isBgm);
    if (!isManual) {
      $('addSearchQ').placeholder = isBgm ? '输入中文或日文番名' : '输入日文或英文番名';
      if (!desktop || !desktop.searchAnime) {
        $('addSearchHint').textContent = '在线搜索仅桌面版可用';
        $('addSearchBtn').disabled = true;
      } else {
        $('addSearchBtn').disabled = false;
        var currentQ = $('addSearchQ').value.trim();
        if (currentQ) {
          runAddSearch();
        } else {
          addSearchItems = [];
          $('addSearchHint').textContent = '';
          $('addSearchResults').innerHTML = '';
        }
      }
      setTimeout(function () { $('addSearchQ').focus(); }, 0);
    } else {
      setTimeout(function () { $('addTitle').focus(); }, 0);
    }
  }
  function openAddModal(initialTab) {
    addFocus = document.activeElement;
    resetManualForm();
    addSearchItems = [];
    addLastQuery = '';
    $('addSearchQ').value = '';
    $('addSearchHint').textContent = '';
    $('addSearchResults').innerHTML = '';
    $('addModal').classList.remove('hidden');
    $('addScrim').classList.remove('hidden');
    setAddTab(initialTab || (desktop && desktop.searchAnime ? 'bangumi' : 'manual'));
  }
  function closeAddModal() {
    addSearchSeq++;
    $('addModal').classList.add('hidden');
    $('addScrim').classList.add('hidden');
    if (addFocus && addFocus.isConnected) addFocus.focus();
  }
  function isSearchItemTracked(item, subSet) {
    var names = [item.cn, item.title, item.native, item.romaji, item.english].concat(item.aliases || [], item.synonyms || []);
    for (var i = 0; i < names.length; i++) {
      if (names[i] && subSet[canonical(names[i])]) return true;
    }
    return false;
  }
  function renderAddSkeleton() {
    var skel = '<div class="add-card add-skeleton"><div class="skel-box"></div><div><div class="skel-line"></div><div class="skel-line sm"></div><div class="skel-line xs"></div></div></div>';
    $('addSearchResults').innerHTML = skel + skel + skel;
  }
  function renderAddResults() {
    var box = $('addSearchResults');
    if (!addSearchItems.length) {
      var switchBtn = addTab === 'bangumi'
        ? '<button type="button" class="btn" data-add-tab="anilist">用 AniList 搜</button>'
        : '<button type="button" class="btn" data-add-tab="bangumi">用 Bangumi 搜</button>';
      box.innerHTML = '<div class="add-empty"><div>未找到「' + esc(addLastQuery) + '」</div>' +
        '<div class="row" style="justify-content:center;margin-top:4px">' + switchBtn +
        '<button type="button" class="btn primary" data-act="manualWithQuery">手动添加</button></div></div>';
      return;
    }
    var subSet = activeSubSet();
    box.innerHTML = addSearchItems.map(function (it, idx) {
      var isBgm = it.source === 'bangumi';
      var primary = isBgm ? (it.cn || it.title || it.native || '(未命名)') : (it.native || it.romaji || it.english || '(未命名)');
      var secondary = isBgm
        ? (it.native && it.native !== primary ? it.native : '')
        : [it.romaji !== primary ? it.romaji : '', it.english && it.english !== primary && it.english !== it.romaji ? it.english : ''].filter(Boolean).join(' · ');
      var tracked = isSearchItemTracked(it, subSet);
      var meta = [];
      if (it.platform) meta.push('<span class="pill">' + esc(it.platform) + '</span>');
      if (it.episodes > 0) meta.push('<span class="pill">全 ' + it.episodes + ' 话</span>');
      if (it.startDate) meta.push('<span class="pill">' + esc(it.startDate.slice(0, 4)) + '</span>');
      if (it.score > 0) meta.push('<span class="add-score">★ ' + it.score.toFixed(1) + '</span>');
      if (it.rank > 0) meta.push('<span class="add-rank">#' + it.rank + '</span>');
      (it.genres || []).slice(0, 3).forEach(function (g) { meta.push('<span class="pill">' + esc(g) + '</span>'); });
      return '<div class="add-card">' +
        '<div class="add-poster">' + posterContent(primary, it.cover, false) + '</div>' +
        '<div class="add-info">' +
          '<div class="add-title" title="' + esc(primary) + '">' + esc(primary) + '</div>' +
          (secondary ? '<div class="add-sub" title="' + esc(secondary) + '">' + esc(secondary) + '</div>' : '') +
          (it.summary ? '<div class="add-summary" title="' + esc(it.summary) + '">' + esc(it.summary) + '</div>' : '') +
          '<div class="add-meta">' + meta.join('') + '</div>' +
        '</div>' +
        '<div class="add-acts">' +
          (tracked
            ? '<span class="sea-added">✓ 已添加</span>'
            : '<button type="button" class="btn primary" data-act="addFromSearch" data-idx="' + idx + '">＋ 添加</button>' +
              '<button type="button" class="btn" data-act="prefillManual" data-idx="' + idx + '">' + (isBgm ? '编辑' : '改名') + '</button>') +
        '</div></div>';
    }).join('');
  }
  async function runAddSearch() {
    var q = $('addSearchQ').value.trim();
    if (!q) {
      $('addSearchHint').textContent = '';
      $('addSearchResults').innerHTML = '';
      $('addSearchQ').focus();
      return;
    }
    if (!desktop || !desktop.searchAnime) {
      setAddTab('manual');
      $('addTitle').value = q;
      updateAddCoverPreview();
      return;
    }
    var source = addTab === 'anilist' ? 'anilist' : 'bangumi';
    var sort = source === 'bangumi' ? ($('addBgmSort').value || 'match') : 'match';
    var seq = ++addSearchSeq;
    addLastQuery = q;
    $('addSearchBtn').disabled = true;
    $('addSearchHint').textContent = '搜索中…';
    renderAddSkeleton();
    try {
      var res = await desktop.searchAnime(q, { source: source, sort: sort });
      if (seq !== addSearchSeq) return;
      if (res && res.ok === false) throw new Error(res.error || '搜索失败');
      var list = Array.isArray(res) ? res : (Array.isArray(res && res.list) ? res.list : []);
      addSearchItems = list;
      $('addSearchHint').textContent = list.length ? ('共 ' + list.length + ' 条') : '';
      renderAddResults();
    } catch (e) {
      if (seq !== addSearchSeq) return;
      addSearchItems = [];
      $('addSearchHint').textContent = '';
      $('addSearchResults').innerHTML = '<div class="add-empty"><div>搜索失败：' + esc(String((e && e.message) || e)) + '</div>' +
        '<button type="button" class="btn primary" data-act="manualWithQuery">手动添加</button></div>';
    } finally {
      if (seq === addSearchSeq) $('addSearchBtn').disabled = false;
    }
  }
  function addAnimeFromSearch(idx) {
    var it = addSearchItems[idx];
    if (!it) return;
    var isBgm = it.source === 'bangumi';
    var title = isBgm ? (it.cn || it.title || it.native || '') : (it.native || it.romaji || it.english || '');
    if (!title) return;
    var subSet = activeSubSet();
    if (isSearchItemTracked(it, subSet)) { toast('已在追更库中'); return; }
    var aliasesList = Array.from(new Set([it.cn, it.native, it.romaji, it.english].concat(it.aliases || [], it.synonyms || []).filter(Boolean)));
    var sd = it.startDate || '';
    var quarter = /^\d{4}-\d{2}-\d{2}$/.test(sd) ? currentQuarter(parseYmd(sd)) : '';
    var t = mk({ title: title, kind: 'media', date: sd || todayStr(), time: '' });
    var m = mediaOf(t);
    m.cover = it.cover || '';
    m.total = it.episodes > 0 ? it.episodes : 0;
    m.startDate = sd;
    m.jp = it.native || '';
    m.aliases = aliasesList;
    m.quarter = quarter;
    m.src = isBgm ? 'bangumi' : 'anilist';
    m.status = 'watching';
    m.url = it.url || biliSearchUrl(title);
    m.noRepeat = true;
    t.hideInWidget = true;
    t.tags = (it.genres || []).slice(0, 4);
    var notes = [];
    if (it.native && it.native !== title) notes.push('原名：' + it.native);
    if (it.score > 0) notes.push('评分：' + it.score.toFixed(1) + '（' + (isBgm ? 'Bangumi' : 'AniList') + '）');
    if (it.summary) notes.push(it.summary);
    if (notes.length) t.notes = notes.join('\n');
    tasks.unshift(t);
    save();
    render();
    renderAddResults();
    toast('已加入《' + title + '》');
    if (needsDetails(m)) queueEnrich(t);
  }
  function prefillManualFromSearch(idx) {
    var it = addSearchItems[idx];
    if (!it) return;
    resetManualForm();
    var isBgm = it.source === 'bangumi';
    var primary = isBgm ? (it.cn || it.title || it.native || '') : (it.native || it.romaji || it.english || '');
    var aliasesList = Array.from(new Set([it.romaji, it.english].concat(it.aliases || [], it.synonyms || []).filter(function (x) { return x && x !== primary && x !== it.native; })));
    addPrefillStart = it.startDate || '';
    $('addTitle').value = primary;
    $('addTotal').value = it.episodes > 0 ? String(it.episodes) : '';
    $('addTags').value = (it.genres || []).slice(0, 4).join(', ');
    $('addJp').value = it.native || '';
    $('addAliases').value = aliasesList.join(', ');
    $('addCover').value = it.cover || '';
    $('addUrl').value = it.url || '';
    $('addMoreDetails').open = true;
    updateAddCoverPreview();
    setAddTab('manual');
    setTimeout(function () { $('addTitle').focus(); $('addTitle').select(); }, 0);
  }
  function submitAddManual() {
    var title = $('addTitle').value.trim();
    if (!title) {
      toast('请填写番名');
      $('addTitle').focus();
      return;
    }
    if (activeSubSet()[canonical(title)]) {
      toast('《' + title + '》已在追更库中');
      return;
    }
    var total = Math.max(0, parseInt($('addTotal').value, 10) || 0);
    var prog = Math.max(0, parseInt($('addProg').value, 10) || 0);
    if (total > 0 && prog > total) prog = total;
    var stBtn = $('addStatus').querySelector('.on');
    var st = stBtn ? stBtn.dataset.addSt : 'watching';
    if (st === 'watching' && total > 0 && prog === total) st = 'done';
    var sd = addPrefillStart || '';
    var tags = $('addTags').value.split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
    var jp = $('addJp').value.trim();
    var aliasesList = Array.from(new Set($('addAliases').value.split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean)));
    var cover = $('addCover').value.trim();
    var url = $('addUrl').value.trim() || biliSearchUrl(title);

    var t = mk({ title: title, kind: 'media', date: sd || todayStr(), time: '', tags: tags });
    var m = mediaOf(t);
    m.status = st;
    m.total = total;
    m.progress = prog;
    m.startDate = sd;
    m.jp = jp;
    if (aliasesList.length) m.aliases = aliasesList;
    m.cover = cover;
    m.url = url;
    m.quarter = /^\d{4}-\d{2}-\d{2}$/.test(sd) ? currentQuarter(parseYmd(sd)) : '';
    m.src = '手动添加';
    m.noRepeat = true;
    t.hideInWidget = true;
    if (st === 'done' || st === 'dropped') closeSeries(t);
    tasks.unshift(t);
    save();
    closeAddModal();
    render();
    toast('已添加《' + title + '》');
    queueEnrich(t);
  }

  $('addModal').addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var items = Array.from(this.querySelectorAll('button,input,select,textarea,summary')).filter(function (el) { return !el.disabled && el.getClientRects().length; });
    if (!items.length) return;
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  $('addSearchForm').addEventListener('submit', function (e) { e.preventDefault(); runAddSearch(); });
  $('addSearchQ').addEventListener('input', function () {
    if (!this.value.trim()) {
      $('addSearchHint').textContent = '';
      $('addSearchResults').innerHTML = '';
    }
  });
  $('addBgmSort').addEventListener('change', function () {
    if (addTab === 'bangumi' && $('addSearchQ').value.trim()) runAddSearch();
  });
  $('addManualPanel').addEventListener('submit', function (e) { e.preventDefault(); submitAddManual(); });
  $('addTitle').addEventListener('input', updateAddCoverPreview);
  $('addCover').addEventListener('input', updateAddCoverPreview);

  /* ============ 找资源 ============ */
  var resourceSearch = createResourceSearch({ $, desktop, decide, library: function () { return shelf; }, mediaTasks, airedCount, esc, fmtSize, toast, openUrl });
  function closeResModal() { resourceSearch.close(); }
  function checkSources() {
    var box = $('resSources');
    if (!desktop || !desktop.checkSources) { if (box) box.innerHTML = '<div class="hint">请在桌面版中测试连接。</div>'; return; }
    if (box) box.innerHTML = '<div class="hint">正在连接资源站点…</div>';
    desktop.checkSources().then(function (r) {
      if (!box) return;
      var h = '<div class="hint" style="margin-bottom:6px">当前网络：' + (r && r.proxy ? ('使用代理 ' + esc(r.proxy)) : '直连') + '</div>';
      (r && r.list || []).forEach(function (x) {
        h += '<div class="src-row"><span class="dot' + (x.ok ? ' ok' : ' bad') + '"></span>' +
          '<b>' + esc(x.name) + '</b><span class="hint">' + esc(String(x.info || '').slice(0, 40)) + '</span></div>';
      });
      box.innerHTML = h;
    })['catch'](function (e) { if (box) box.innerHTML = '<div class="hint">检测失败：' + esc(String((e && e.message) || e)) + '</div>'; });
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n <= 0) return '';
    var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (n >= 100 ? Math.round(n) : n.toFixed(n < 10 ? 2 : 1)) + u[i];
  }

  async function enrichAll() {
    if (!desktop?.enrichTitle) { toast('请在桌面版中补齐番剧资料'); return; }
    var button = document.querySelector('[data-act="enrichAll"]');
    if (button.disabled) return;
    var list = mediaTasks().filter(function (t) { return needsDetails(mediaOf(t)); });
    if (!list.length) { toast('封面、开播日和总话数都已齐全'); return; }
    var pages = new Map();
    var done = 0;
    button.disabled = true;
    try {
      for (var i = 0; i < list.length; i++) {
        var t = list[i];
        if (i) await new Promise(function (resolve) { setTimeout(resolve, 180); });
        button.textContent = '正在查找 ' + (i + 1) + '/' + list.length;
        if (findAnime(t.id) !== t || !needsDetails(t.media)) continue;
        var name = t.title;
        var result = await lookupDetails(t, pages).catch(function () { return null; });
        if (t.title === name && fillDetails(t, result)) done++;
      }
      if (done) { save(); render(); }
      toast(done ? '已补充 ' + done + ' 部番剧的资料' : '未找到可补充的资料');
    } finally {
      button.disabled = false;
      button.textContent = '补齐资料';
    }
  }

  /* ============ 到点提醒 ============ */
  function pushNotifySchedule() {
    if (!desktop || !desktop.setNotifySchedule) return;
    var ds = todayStr(), out = [], todayTitles = [];
    mediaTasks().forEach(function (t) {
      var day = sourceDay(t, ds);
      if (onAnimeSchedule(t) && (isRep(t) ? airsOn(t, ds) : day === t.date)) todayTitles.push(t.title || '');
      if (!t.time || mediaOf(t).status !== 'watching' || t.media.airMode === 'web') return;
      if (!occurrencesInRange(t, day, day).length || isDone(t, day)) return;
      out.push({ id: t.id, title: t.title || '', time: dispTime(t.time), extra: progText(t) });
    });
    desktop.setNotifySchedule({
      items: out,
      todayTitles: todayTitles,
      dailySummary: settings.dailySummary === true,
      summaryTime: settings.summaryTime || '09:00'
    });
  }

  /* ============ 编辑抽屉 ============ */
  function openDrawer(t, d) {
    if (!t || !tasks.includes(t)) return;
    editing = { task: t, date: d || statusOf(t).date };
    var x = t;
    $('editPoster').innerHTML = posterContent(x.title, mediaOf(x).cover, true);
    $('fTitle').value = x.title;
    $('fDate').value = x.date;
    $('fTime').value = x.time || '';
    $('fTags').value = (x.tags || []).join(', ');
    $('fNotes').value = x.notes || '';
    $('fRepType').value = ((x.repeat && x.repeat.type) === 'weekly') ? 'weekly' : 'none';
    $('fEndMode').value = (x.repeat && x.repeat.endMode) || 'never';
    $('fEndCount').value = (x.repeat && x.repeat.count) || 10;
    $('fEndUntil').value = (x.repeat && x.repeat.until) || addDays(x.date, 30);
    var mm = mediaOf(x);
    $('fMStatus').querySelectorAll('.chip').forEach(function (c) {
      c.classList.toggle('on', c.getAttribute('data-mst') === (mm.status || 'watching'));
    });
    $('fProg').value = mm.progress || 0;
    $('fTotal').value = mm.total || '';
    $('fRating').value = mm.rating || '';
    $('fStart').value = mm.startDate || '';
    $('fWeeks').value = String(Math.max(1, mm.weeks || 1));
    $('fPauseFrom').value = mm.pauseFrom || '';
    $('fPauseTo').value = mm.pauseTo || '';
    $('fHideWidget').checked = !!x.hideInWidget;
    $('fUrl').value = mm.url || '';
    renderWatchLog(x);
    renderRepOpts();
    $('drawer').querySelectorAll('details').forEach(function (el) { el.open = false; });
    updateDrawerHints();
    $('drawer').classList.remove('hidden');
    $('drawer').querySelector('.drawer-body').scrollTop = 0;
    $('scrim').classList.remove('hidden');
    $('drawer').focus({ preventScroll: true });
  }
  function updateDrawerHints() {
    $('infoHint').textContent = +$('fRating').value ? $('fRating').value + ' 分' : $('fUrl').value ? '已添加平台链接' : '评分与链接';
    $('airHint').textContent = [$('fWeeks').selectedOptions[0]?.textContent, $('fPauseFrom').value && $('fPauseTo').value ? '已安排停更' : ''].filter(Boolean).join(' · ');
    $('dateHint').textContent = [$('fDate').value, $('fTime').value, $('fRepType').selectedOptions[0].textContent].filter(Boolean).join(' · ');
    $('notesHint').textContent = $('fTags').value || ($('fNotes').value ? '已添加备注' : '');
  }
  $('drawer').addEventListener('toggle', function (e) {
    if (e.target.tagName !== 'DETAILS') return;
    if (!e.target.open) updateDrawerHints();
    else e.target.scrollIntoView({ block: 'nearest' });
  }, true);
  $('drawer').addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var items = Array.from(this.querySelectorAll('button,input,textarea,select,summary')).filter(function (el) { return !el.disabled && el.getClientRects().length; });
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && (e.target === first || e.target === this)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
  }, true);
  function closeDrawer() {
    $('drawer').classList.add('hidden');
    $('scrim').classList.add('hidden');
    editing = null;
    if (pendingReload) { pendingReload = false; reloadData(); }
  }
  function renderWatchLog(t) {
    var m = mediaOf(t);
    var box = $('watchLogBox'), list = $('watchLogList');
    if (!box || !list) return;
    var log = (m && m.watchLog instanceof Array) ? m.watchLog : [];
    if (!log.length) { box.classList.add('hidden'); list.innerHTML = ''; return; }
    box.classList.remove('hidden');
    var last = log[log.length - 1];
    $('lastWatch').textContent = '第 ' + last.ep + ' ' + m.unit + ' · ' + last.at;
    var h = '';
    log.slice(-8).reverse().forEach(function (x) {
      h += '<div>第 ' + esc(x.ep || '?') + ' ' + esc(m.unit || '话') + ' · ' + esc(x.at || '') + '</div>';
    });
    var n = airedCount(t);
    if (n) h += '<div style="margin-top:4px">当前更新到第 ' + n + ' ' + (m.unit || '话') + ' · 还有 ' + Math.max(0, n - (m.progress || 0)) + ' ' + (m.unit || '话') + '未看</div>';
    list.innerHTML = h;
  }

  function renderRepOpts() {
    var r = editing.task.repeat || { type: 'none' };
    var type = $('fRepType').value;
    $('repEndWrap').style.display = (type === 'none') ? 'none' : 'block';
    var h = '';
    if (type === 'weekly') {
      h = ivRow('每', '周重复一次');
      h += '<div class="chips" style="margin-top:10px">';
      [1, 2, 3, 4, 5, 6, 0].forEach(function (w) {
        var on = (r.weekdays || []).indexOf(w) >= 0;
        h += '<button class="chip' + (on ? ' on' : '') + '" data-wd="' + w + '">' + WD[w] + '</button>';
      });
      h += '</div>';
    }
    $('fRepOpts').innerHTML = h;
    updateEndFields();
  }
  function updateEndFields() {
    $('fEndCount').style.display = ($('fEndMode').value === 'count') ? 'block' : 'none';
    $('fEndUntil').style.display = ($('fEndMode').value === 'until') ? 'block' : 'none';
    updateSummary();
  }
  function ivRow(a, b) {
    var t = editing.task, iv = (t.repeat && t.repeat.interval) || 1;
    return '<div class="row"><span>' + a + '</span><input type="number" min="1" max="99" class="inp w-auto" id="fInterval" style="width:78px" value="' + iv + '"><span>' + b + '</span></div>';
  }
  function updateSummary() {
    var r = readRepeat();
    $('repSummary').textContent = r.type === 'none' ? '' : '更新安排：' + repText(r);
  }
  function readRepeat() {
    var type = $('fRepType').value, r = {
      type: type, interval: 1, weekdays: [], monthMode: 'day', monthDay: 1, ordinal: 1, weekday: 1,
      endMode: $('fEndMode').value, count: +$('fEndCount').value || 10, until: $('fEndUntil').value || ''
    };
    if (type === 'none') return r;
    var iv = $('fInterval'); r.interval = Math.max(1, Math.min(99, +(iv ? iv.value : 1) || 1));
    if (type === 'weekly') {
      var w = [];
      $('fRepOpts').querySelectorAll('.chip.on').forEach(function (c) { w.push(+c.getAttribute('data-wd')); });
      r.weekdays = w.length ? w : [parseYmd($('fDate').value || todayStr()).getDay()];
    }
    if (r.endMode !== 'count') r.count = 10;
    if (r.endMode !== 'until') r.until = '';
    return r;
  }

  async function saveTask() {
    if (!editing || editing.saving) return;
    var t = editing.task;
    var editor = editing;
    var from = $('fPauseFrom').value, to = $('fPauseTo').value;
    if ((from || to) && (!from || !to || from > to)) { toast('请填写完整的停更日期，结束日不能早于开始日'); return; }
    var checkIds = ['fProg', 'fTotal', 'fInterval', 'fEndCount'];
    for (var i = 0; i < checkIds.length; i++) {
      var id = checkIds[i], field = $(id);
      if (field && (id !== 'fEndCount' || $('fEndMode').value === 'count') && !field.validity.valid) {
        toast('请检查话数和重复次数，填写有效整数');
        return;
      }
    }
    var before = structuredClone(t);
    if (!tasks.includes(t)) { closeDrawer(); toast('记录已变化，请重新打开'); return; }
    t.title = $('fTitle').value.trim() || '(未命名)';
    t.date = $('fDate').value || (!t.date && $('fRepType').value === 'none' ? '' : todayStr());
    if (t.time !== $('fTime').value && t.media) delete t.media.airDayOffset;
    t.time = $('fTime').value || '';
    t.notes = $('fNotes').value;
    t.tags = $('fTags').value.split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
    t.kind = 'media';
    var ms = $('fMStatus').querySelector('.chip.on');
    var m = mediaOf(t);
    m.type = '动画';
    m.progress = Math.max(0, +$('fProg').value || 0);
    m.total = Math.max(0, +$('fTotal').value || 0);
    m.status = ms ? ms.getAttribute('data-mst') : 'watching';
    m.rating = Math.max(0, Math.min(10, Number($('fRating').value) || 0));
    m.startDate = $('fStart').value || '';
    m.weeks = Math.max(1, +$('fWeeks').value || 1);
    m.pauseFrom = $('fPauseFrom').value || '';
    m.pauseTo = $('fPauseTo').value || '';
    if (!m.pauseFrom || !m.pauseTo) { m.pauseFrom = ''; m.pauseTo = ''; }
    m.url = $('fUrl').value.trim();
    if (m.total > 0 && m.progress > m.total) m.progress = m.total;
    t.hideInWidget = !!$('fHideWidget').checked;
    var old = t.repeat;
    t.repeat = readRepeat();
    var r = t.repeat;
    var endEdited = old && (old.endMode !== r.endMode ||
      (r.endMode === 'count' && old.count !== r.count) || (r.endMode === 'until' && old.until !== r.until));
    if (r.type === 'weekly' && (endEdited || old?.manualEnd)) r.manualEnd = true;
    if (old?._autoClosed && !endEdited) r._autoClosed = true;
    if (m.status === 'watching' && m.total > 0 && m.progress === m.total) m.status = 'done';
    if (m.status === 'done' || m.status === 'dropped') {
      closeSeries(t);
    } else if (t.repeat && t.repeat.endMode === 'until' && t.repeat._autoClosed) {
      t.repeat.endMode = 'never'; t.repeat.until = ''; t.repeat._autoClosed = false;
    }
    m.noRepeat = !(t.repeat && t.repeat.type === 'weekly');
    if (!m.noRepeat && m.status === 'watching' && !r.manualEnd) ensureWeeklyRepeat(t);
    t.updatedAt = Date.now();
    editor.saving = true;
    var saved = await save();
    editor.saving = false;
    if (desktop && !saved) {
      Object.keys(t).forEach(function (key) { if (!(key in before)) delete t[key]; });
      Object.assign(t, before);
      render();
      return;
    }
    if (editing === editor) closeDrawer();
    render();
    toast('已保存');
    if (t.repeat.type !== 'none' && t.media.status === 'watching') {
      var occ = occurrencesInRange(t, t.date, addDays(t.date, 365));
      if (!occ.length) toast('从所选日期起一年内都没有更新，请检查重复设置。');
    }
  }

  function deleteTask(id) {
    var i = tasks.findIndex(function (x) { return x.id === id; }); if (i < 0) return;
    var t = tasks[i]; tasks.splice(i, 1); save(); closeDrawer(); render();
    toast('已删除「' + (t.title || '番剧') + '」', '撤销', function () {
      tasks.splice(Math.min(i, tasks.length), 0, t); save(); render();
    });
  }

  var toastTimer = null;
  function toast(msg, act, cb) {
    var toastParent = document.querySelector('#shelf[open]') || document.body;
    if ($('toast').parentElement !== toastParent) toastParent.append($('toast'));
    $('toastMsg').textContent = msg;
    var b = $('toastAct');
    b.textContent = act || '';
    b.style.display = act ? 'block' : 'none';
    b.onclick = function () { hideToast(); if (cb) cb(); };
    $('toast').classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, act ? 6000 : 2400);
  }
  function hideToast() { $('toast').classList.add('hidden'); }

  /* ============ 导入导出 ============ */
  function download(name, text, mime) {
    var type = mime || 'text/plain;charset=utf-8';
    var url = '';
    try {
      if (window.URL && typeof URL.createObjectURL === 'function') url = URL.createObjectURL(new Blob([text], { type: type }));
    } catch (e) { }
    if (!url) url = 'data:' + type.split(';')[0] + ';charset=utf-8,' + encodeURIComponent(text);
    var a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { try { if (url.indexOf('blob:') === 0) URL.revokeObjectURL(url); } catch (e) { } a.remove(); }, 200);
  }
  function buildBackup() {
    return JSON.stringify({ app: 'zhuifanben', appVersion: APP_VER, exportedAt: new Date().toISOString(), settings: settings, tasks: tasks }, null, 2);
  }
  async function exportJSON() {
    try {
      var data = JSON.parse(buildBackup());
      delete data.settings.downloads;
      if (desktop) data = await desktop.exportBackup(data);
      download('追番本备份-' + todayStr() + '.json', JSON.stringify(data, null, 2), 'application/json');
      toast('已导出 ' + data.tasks.length + ' 条记录');
    } catch (e) { toast('导出失败：' + e.message); }
  }
  function importJSON(file) {
    var fr = new FileReader();
    fr.onload = async function () {
      try {
        var d = JSON.parse(fr.result);
        var arr = Array.isArray(d) ? d : d.tasks;
        if (!Array.isArray(arr) || arr.some(function (t) { return typeof t?.title !== 'string'; })) throw Error('请检查番剧记录格式');
        var hasSettings = !!(d && typeof d === 'object' && d.settings && typeof d.settings === 'object');
        var choice = await decide('导入 ' + arr.length + ' 条记录？', '追加会保留已有番剧。覆盖会替换当前记录' + (hasSettings ? '和设置' : '') + '。保留本机路径及 qB 地址。', '覆盖导入', '追加导入');
        if (choice !== 'ok' && choice !== 'alt') return;
        var mode = choice === 'ok';
        var used = new Set(mode ? [] : tasks.map(function (t) { return t.id; }));
        var norm = arr.map(function (x) {
          var t = mk(x); t.id = x.id && !used.has(x.id) ? x.id : uid(); used.add(t.id); return t;
        });
        var next = { tasks: mode ? norm : tasks.concat(norm), settings: mode && hasSettings ? Object.assign({ theme: 'light' }, d.settings) : Object.assign({}, settings) };
        delete next.settings.downloads;
        if (settings.downloads) next.settings.downloads = settings.downloads;
        if (desktop) {
          if (mode && d.preferences) {
            next.preferences = d.preferences;
            next.backupVersion = d.backupVersion;
          }
          await desktop.importBackup(next);
          location.reload();
          return;
        }
        if (!storeOK) throw Error('本地存储不可用');
        var previous = localStorage.getItem(KEY);
        localStorage.setItem(KEY, JSON.stringify(next.tasks));
        try { localStorage.setItem(SKEY, JSON.stringify(next.settings)); }
        catch (err) {
          if (previous === null) localStorage.removeItem(KEY);
          else localStorage.setItem(KEY, previous);
          throw err;
        }
        tasks = next.tasks; settings = next.settings;
        applyTheme(); applySettingsUI(); render(); toast('已导入 ' + norm.length + ' 条');
      } catch (e) { toast('导入失败：' + e.message.split('Error: ').at(-1)); }
    };
    fr.onerror = function () { toast('导入失败：文件无法读取'); };
    fr.readAsText(file);
  }

  /* ============ 设置与桌面版接入 ============ */
  function applySettingsUI() {
    var d = $('swDaily'); if (d) d.checked = settings.dailySummary === true;
    var dt = $('dailyTime'); if (dt) dt.value = settings.summaryTime || '09:00';
    $('dailyTimeRow').hidden = !settings.dailySummary;
    $('swWatchSync').checked = watchSync();
    $('swAutoRss').checked = settings.autoRss !== false;
    $('watchThreshold').value = Math.round(watchRatio() * 100);
    $('watchThresholdRow').hidden = !watchSync();
    var tz = $('swTz'); if (tz) tz.checked = settings.tzConvert !== false;
    var th = $('tzHint');
    if (th) th.textContent = settings.tzConvert !== false
      ? '播出时间会随电脑的时区自动调整。'
      : '当前显示的是日本时间。';
  }
  function watchRatio() {
    var x = settings.watchPercent;
    return (typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 100 ? x : 90) / 100;
  }
  function watchSync() {
    if (typeof settings.watchSync === 'boolean') return settings.watchSync;
    try { return localStorage.getItem('autoSync') !== 'off'; } catch { return true; }
  }
  var downloadStatusSeq = 0;
  function readDownloadControls() {
    var cfg = {
      root: $('downloadRoot').value.trim(),
      player: $('playExe').value.trim(),
      qb: $('qbAddress').value.trim()
    };
    if ($('swAllowLan')?.checked) {
      cfg.allowLan = true;
      var u = $('qbUser')?.value.trim() || '';
      var p = $('qbPass')?.value || '';
      if (u) cfg.qbUser = u;
      if (p) cfg.qbPass = p;
    }
    return cfg;
  }
  function syncLanUI(allowLan) {
    if ($('qbAuthRow')) $('qbAuthRow').hidden = !allowLan;
    if ($('qbAddress')) $('qbAddress').placeholder = allowLan ? 'http://192.168.1.10:8080' : 'http://127.0.0.1:8080';
  }
  async function loadDownloadSettings() {
    if (!desktop?.librarySettings) return;
    try {
      var d = await desktop.librarySettings();
      if (d?.player) detectedPlayerPath = d.player;
      var activeId = document.activeElement?.id || '';
      if (!$('setModal').classList.contains('hidden') && !['downloadRoot', 'playExe', 'qbAddress', 'qbUser', 'qbPass'].includes(activeId)) {
        $('downloadRoot').value = d.root || '';
        $('playExe').value = d.player || '';
        $('qbAddress').value = d.qb || '';
        if ($('swAllowLan')) $('swAllowLan').checked = !!d.allowLan;
        syncLanUI(!!d.allowLan);
        if ($('qbUser')) $('qbUser').value = d.qbUser || '';
        if ($('qbPass')) $('qbPass').value = d.qbPass || '';
        if (document.querySelector('[data-set-tab="downloads"]').classList.contains('on')) testDownload(false);
      }
    } catch (e) { $('configStatus').textContent = e.message; }
  }
  async function testDownload(saveConfig, saved) {
    if (!desktop?.testLibrarySettings) return;
    var value = readDownloadControls(), seq = ++downloadStatusSeq;
    $('configStatus').textContent = '正在检查…';
    try {
      var r = await desktop.testLibrarySettings(value);
      if (seq !== downloadStatusSeq) return;
      if (saveConfig) {
        if (!r.root || !r.player) {
          $('configStatus').textContent = '未保存 · ' + [!r.root && '番剧目录不可用', !r.player && '找不到播放器'].filter(Boolean).join(' · ');
          return;
        }
        var next = Object.assign({}, settings, { downloads: r.config || value });
        await desktop.save({ tasks: tasks, settings: next }, false);
        settings.downloads = next.downloads;
        if (next.downloads?.player) detectedPlayerPath = next.downloads.player;
        if (seq !== downloadStatusSeq) { shelf?.refresh(true); return; }
        if (r.config) {
          $('downloadRoot').value = r.config.root || '';
          $('playExe').value = r.config.player || '';
          $('qbAddress').value = r.config.qb || '';
          if ($('swAllowLan')) $('swAllowLan').checked = !!r.config.allowLan;
          syncLanUI(!!r.config.allowLan);
          if ($('qbUser')) $('qbUser').value = r.config.qbUser || '';
          if ($('qbPass')) $('qbPass').value = r.config.qbPass || '';
        }
        shelf?.refresh(true);
        if (r.history === null) {
          $('configStatus').textContent = '已保存 · 正在检测播放记录…';
          return testDownload(false, true);
        }
      }
      $('configStatus').textContent = (saveConfig || saved ? '已保存 · ' : '') +
        '目录' + (r.root ? '可用' : '不可用') +
        ' · 播放器' + (r.player ? '可用' : '不可用') +
        ' · qB ' + (r.qB ? '已连接' : '未连接或需启用本地访问') +
        (r.history ? ' · 记录可读取' : r.history === null && r.player ? ' · 保存后检测播放记录' : ' · 播放记录不可用');
    } catch (e) {
      if (seq === downloadStatusSeq) $('configStatus').textContent = '检查失败：' + e.message;
    }
  }
  async function refreshBackupStamp() {
    if (!desktop?.listBackups) return;
    try {
      var m = (await desktop.listBackups())[0]?.mtime;
      $('backupStamp').textContent = m ? '最近备份：' + new Date(m).toLocaleString('zh-CN', { hour12: false }) : '暂无备份';
    } catch (e) { $('backupStamp').textContent = '无法读取备份列表'; }
  }
  function syncFeeds(feeds, linked) {
    if (settings.autoRss === false) return [];
    var seen = new Set(settings.rssSeen || []), added = [];
    var baseline = !Array.isArray(settings.rssSeen) && tasks.some(isAnimeRecord);
    var before = seen.size;
    for (var i = 0; i < feeds.length; i++) {
      var f = feeds[i];
      if (seen.has(f.uid)) continue;
      if (!baseline && !linked.has(f.uid)) {
        if (!f.articles.length || !f.name.trim()) continue;
        var existing = added.find(function (pair) { return canonical(pair[1].title) === canonical(f.name); });
        if (existing) { linked.set(f.uid, existing[1]); seen.add(f.uid); continue; }
        var t = mk({ title: f.name, kind: 'media' });
        t.media.feedUid = f.uid;
        t.media.src = 'RSS';
        t.media.noRepeat = true;
        tasks.push(t); added.push([f.uid, t]);
      }
      seen.add(f.uid);
    }
    if (baseline || before !== seen.size) {
      settings.rssSeen = Array.from(seen);
      save();
      if (added.length) toast('已根据 qB 订阅添加 ' + added.length + ' 部新番');
    }
    if (added.length) queueMicrotask(fillCachedDetails);
    return added;
  }

  function finishBoot() {
    if (desktop && desktop.library) {
      shelf = createLibrary({
        getSettings: function () { return settings; },
        decide: decide, save: save, syncFeeds: syncFeeds,
        watchSync: watchSync, watchRatio: watchRatio,
        autoRss: function () { return settings.autoRss !== false; },
        mediaTasks: mediaTasks, watchOne: watchOne, markThrough: markThrough,
        esc: esc, toast: toast, render: render, airedCount: airedCount,
        resourceSearch: resourceSearch, getPlayerName: getPlayerName,
        editing: function () { return editing || decision.open; }
      });
    }
    applySettingsUI();
    applyTheme();
    if (normalizeTasks()) save();
    if (desktop) {
      document.querySelectorAll('.browser-setting').forEach(function (el) { el.classList.add('hidden'); });
      refreshDesktopState();
      if (desktop.librarySettings) {
        desktop.librarySettings().then(function (d) {
          if (d && d.player) detectedPlayerPath = d.player;
        })['catch'](function () { });
      }
      if (desktop.diagnostics) {
        desktop.diagnostics().then(function (r) {
          if (r && r.version) {
            APP_VER = r.version;
            APP_TAG = 'v' + APP_VER + ' ' + APP_BY;
            if (window.__airApi) window.__airApi.APP_TAG = APP_TAG;
            var el = $('aboutVersion');
            if (el) el.textContent = APP_TAG;
          }
        })['catch'](function () { });
      }
      if (desktop.onChanged) desktop.onChanged(function () {
        if (editing) { pendingReload = true; return; }
        reloadData();
      });
      if (desktop.onOpenTask) desktop.onOpenTask(function (id) {
        var t = findAnime(id);
        if (t) openDrawer(t, statusOf(t).date);
      });
      if (desktop.onState) desktop.onState(refreshDesktopState);
    } else {
      document.querySelectorAll('.desktop-setting').forEach(function (el) { el.classList.add('hidden'); });
      document.querySelectorAll('.browser-setting').forEach(function (el) { el.classList.remove('hidden'); });
      window.addEventListener('storage', function (e) {
        if (e.key === KEY || e.key === SKEY) { var d = loadLocal(); if (d.tasks) { tasks = d.tasks; render(); } }
      });
    }
    $('aboutVersion').textContent = APP_TAG;
    initSeason();
    fillCachedDetails();
    loadFilters();
    render();
  }

  var settingsFocus = null;
  function openSettings() {
    settingsFocus = document.activeElement;
    applySettingsUI(); applyTheme(); refreshDesktopState();
    $('setModal').classList.remove('hidden'); $('setScrim').classList.remove('hidden');
    loadDownloadSettings(); refreshBackupStamp();
    $('setModal').querySelector('[data-act="setClose"]').focus();
  }
  function closeSettings() {
    $('setModal').classList.add('hidden'); $('setScrim').classList.add('hidden');
    if (settingsFocus && settingsFocus.isConnected) settingsFocus.focus();
  }
  $('setModal').addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var items = Array.from($('setModal').querySelectorAll('button,input,select,summary')).filter(function (x) { return x.getClientRects().length && !x.disabled; });
    var first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  function manageBackups() {
    if (!desktop || !desktop.listBackups) return;
    var box = $('backupList'); box.classList.remove('hidden'); box.textContent = '正在读取备份…';
    desktop.listBackups().then(function (list) {
      if (!list.length) { box.textContent = '还没有自动备份。保存过数据后会生成备份。'; return; }
      box.innerHTML = list.map(function (item) {
        return '<div class="setting-row"><div><span>' + esc(new Date(item.mtime).toLocaleString('zh-CN', { hour12: false })) + '</span><p class="hint">' + esc(item.name) + '</p></div><button class="btn" data-act="restoreSelected" data-name="' + esc(item.name) + '">还原</button></div>';
      }).join('');
    })['catch'](function (e) { box.textContent = '读取备份失败：' + e.message; });
  }
  async function restoreSelected(name) {
    if (!desktop || !desktop.restoreBackup) return;
    if (await decide('还原这份备份？', name + '\n将先备份当前记录。新版备份还会恢复通知、小组件和本地库偏好，保留本机路径。', '还原备份') !== 'ok') return;
    desktop.restoreBackup(name).then(function (r) {
      if (!r.ok) { toast('还原失败：' + r.error); return; }
      location.reload();
    })['catch'](function (e) { toast('还原失败：' + e.message); });
  }
  function refreshDesktopState() {
    if (!desktop || !desktop.getState) return;
    desktop.getState().then(function (s) {
      $('swWidget').checked = !!s.visible;
      var st = $('swTop'); if (st) st.checked = !!s.alwaysOnTop;
      var sa = $('swAuto'); if (sa) sa.checked = !!s.autostart;
      var sn = $('swNotify'); if (sn) sn.checked = !!s.notify;
      $('swTray').checked = s.closeToTray !== false;
      $('swDownloadNotify').checked = s.downloadNotify !== false;
      $('swRssNotify').checked = s.rssNotify !== false;
      document.querySelectorAll('[data-widget-child]').forEach(function (el) { el.hidden = !s.visible; });
      var r = $('opacityRange'), v = $('opacityVal'), pct = Math.round((s.opacity || 0.94) * 100);
      if (r && document.activeElement !== r) r.value = pct;
      if (v) v.textContent = pct + '%';
    })['catch'](function () { });
  }

  /* ============ 事件绑定 ============ */
  document.addEventListener('click', async function (e) {
    var el = e.target.closest('[data-act],[data-tag],[data-view],[data-wd],[data-mst],[data-add-tab],[data-add-st]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    var menu = el.closest(':is(.lib-actions,#seasonView) [popover]');
    if (menu) menu.hidePopover();

    if (el.hasAttribute('data-add-tab')) { setAddTab(el.dataset.addTab); return; }
    if (el.hasAttribute('data-add-st')) {
      $('addStatus').querySelectorAll('[data-add-st]').forEach(function (b) {
        var on = b === el;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      return;
    }
    if (el.hasAttribute('data-mst') && el.parentNode.id === 'fMStatus') {
      $('fMStatus').querySelectorAll('.chip').forEach(function (c) { c.classList.remove('on'); });
      el.classList.add('on');
      return;
    }
    if (el.hasAttribute('data-wd')) { el.classList.toggle('on'); updateSummary(); return; }
    if (el.hasAttribute('data-view')) {
      switchView(el.dataset.view);
      return;
    }
    if (el.hasAttribute('data-tag')) {
      selectedTag = selectedTag === el.getAttribute('data-tag') ? null : el.getAttribute('data-tag');
      renderTagPage();
      return;
    }

    switch (act) {
      case 'openAddModal': openAddModal(); break;
      case 'closeAddModal': closeAddModal(); break;
      case 'addFromSearch': addAnimeFromSearch(Number(el.dataset.idx)); break;
      case 'prefillManual': prefillManualFromSearch(Number(el.dataset.idx)); break;
      case 'manualWithQuery': {
        var q = addLastQuery || $('addSearchQ').value.trim();
        resetManualForm();
        $('addTitle').value = q;
        updateAddCoverPreview();
        setAddTab('manual');
        break;
      }
      case 'submitAddManual': submitAddManual(); break;
      case 'quick': filterLibrary(el.dataset.scope); break;
      case 'resetLibrary': filterLibrary('', true); break;
      case 'filterClear': clearViewFilter(el.getAttribute('data-input')); break;
      case 'clearTag': selectedTag = null; renderTagPage(); break;
      case 'seaLoad': loadSeason(); break;
      case 'openExt': openUrl(el.getAttribute('data-url')); break;
      case 'findRes': resourceSearch.open(el.getAttribute('data-title'), Number(el.dataset.episode) || 0); break;
      case 'resClose': closeResModal(); break;
      case 'resCheck': checkSources(); break;
      case 'siteOpen':
      case 'siteSearch': {
        var sites = {
          mikan: ['https://mikanime.tv/', 'Home/Search?searchstr='],
          dmhy: ['https://share.dmhy.org/', 'topics/list?keyword='],
          kisssub: ['https://www.kisssub.org/', 'search.php?keyword=']
        };
        var site = sites[el.dataset.src];
        if (!site) break;
        var query = el.dataset.act === 'siteSearch' ? $('resQ').value.trim() : '';
        openUrl(site[0] + (query ? site[1] + encodeURIComponent(query) : ''));
        break;
      }
      case 'catchUp': catchUp(el.getAttribute('data-id')); break;
      case 'seaUnsub': {
        var unTitle = el.getAttribute('data-title') || '', unT = null;
        tasks.forEach(function (x) { if (!unT && isAnimeRecord(x) && canonical(x.title) === canonical(unTitle)) unT = x; });
        if (unT) unsubscribe(unT); else toast('没找到这部番剧');
        break;
      }
      case 'unsub': {
        var ut = findAnime(el.getAttribute('data-id'));
        if (ut) unsubscribe(ut);
        break;
      }
      case 'resub': {
        var rt2 = findAnime(el.getAttribute('data-id'));
        if (rt2) resubscribe(rt2);
        break;
      }
      case 'enrichAll': enrichAll(); break;
      case 'seaPrev': sea.quarter = shiftQuarter(sea.quarter || currentQuarter(), -1); syncQuarterSelect(); loadSeason(); break;
      case 'seaNext': sea.quarter = shiftQuarter(sea.quarter || currentQuarter(), 1); syncQuarterSelect(); loadSeason(); break;
      case 'seaPaste': $('seaPasteBox').classList.toggle('hidden'); break;
      case 'seaParsePaste': {
        var ph = $('seaPasteText').value;
        if (!ph || !ph.trim()) { toast('请先粘贴网页源码'); break; }
        seasonRequest++;
        applySeasonHtml(ph, sea.quarter || currentQuarter(), false, Date.now(), '手动粘贴', '');
        toast('已解析粘贴的页面内容');
        break;
      }
      case 'seaOpen': openUrl(el.getAttribute('data-href')); break;
      case 'seaAdd': {
        var sIt = findSeaItem(el.getAttribute('data-si'));
        if (sIt) {
          var prior = tasks.find(function (x) { return isAnimeRecord(x) && canonical(x.title) === canonical(sIt.title); });
          var previous = prior && structuredClone(prior);
          var newSub = addSeasonItem(sIt);
          if (newSub) {
            el.disabled = true;
            var saved = await save();
            if (desktop && !saved) {
              var idx = tasks.indexOf(newSub);
              if (idx >= 0) tasks.splice(idx, 1, ...(previous ? [previous] : []));
              render();
              break;
            }
            render();
            resourceSearch.open(sIt.title);
            queueEnrich(newSub);
          } else toast('这部番已经在追了');
        }
        break;
      }
      case 'seaAddAll': {
        var current = activeSubSet();
        var candidates = seaFiltered().filter(function (it) { return !current[canonical(it.title)]; });
        if (!candidates.length) { toast('没有新的番剧可加入'); break; }
        var original = sea.items;
        if (await decide('加入 ' + candidates.length + ' 部番剧？', '加入当前筛选结果中尚未追更的番剧。已停止追更的番剧会恢复，qB 订阅保持不变。', '批量追番') !== 'ok') break;
        if (original !== sea.items) { toast('新番表已更新，请重新选择'); break; }
        var added = candidates.map(addSeasonItem).filter(Boolean);
        save(); render();
        toast('已加入 ' + added.length + ' 部番剧');
        added.slice(0, 12).forEach(queueEnrich);
        break;
      }
      case 'plus': watchOne(el.getAttribute('data-id')); break;
      case 'open': {
        var t = findAnime(el.getAttribute('data-id'));
        if (t) openDrawer(t, el.getAttribute('data-date'));
        break;
      }
      case 'closeDrawer': closeDrawer(); break;
      case 'save': saveTask(); break;
      case 'pauseWeek': {
        var from = $('fPauseFrom').value || monStart(todayStr());
        $('fPauseFrom').value = from;
        $('fPauseTo').value = addDays(from, 6);
        toast('停更时间为 ' + from + ' 至 ' + $('fPauseTo').value + '，保存后生效');
        break;
      }
      case 'setToday': $('fDate').value = todayStr(); break;
      case 'setTomorrow': $('fDate').value = addDays(todayStr(), 1); break;
      case 'clearTime': $('fTime').value = ''; break;
      case 'export': exportJSON(); break;
      case 'browseRoot': {
        if (!desktop?.pickFolder) { toast('当前环境不支持文件夹选择'); break; }
        try {
          var dir = await desktop.pickFolder($('downloadRoot').value.trim());
          if (dir) {
            $('downloadRoot').value = dir;
            $('downloadRoot').dispatchEvent(new Event('input', { bubbles: true }));
          }
        } catch (err) { toast('选择目录失败：' + err.message); }
        break;
      }
      case 'browsePlayer': {
        if (!desktop?.pickFile) { toast('当前环境不支持文件选择'); break; }
        try {
          var exe = await desktop.pickFile($('playExe').value.trim(), '可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*');
          if (exe) {
            $('playExe').value = exe;
            $('playExe').dispatchEvent(new Event('input', { bubbles: true }));
          }
        } catch (err) { toast('选择播放器失败：' + err.message); }
        break;
      }
      case 'syncQbProxy': {
        if (!desktop?.syncQbProxy) { toast('代理同步仅在桌面版可用'); break; }
        el.disabled = true;
        try {
          var res = await desktop.syncQbProxy();
          toast((res && res.message) || (res && res.ok ? '已同步系统代理到 qB' : '同步代理失败'));
        } catch (err) { toast('同步代理失败：' + err.message); }
        finally { el.disabled = false; }
        break;
      }
      case 'testDownloadConfig': await testDownload(false); break;
      case 'saveDownloadConfig': await testDownload(true); break;
      case 'makeBackup':
        if (desktop) try { await desktop.snapshot(); refreshBackupStamp(); toast('已备份当前记录与设置'); } catch (err) { toast('备份失败：' + err.message); }
        break;
      case 'runDiagnostics':
        if (desktop) try {
          var diag = await desktop.diagnostics();
          $('diagnosticResult').textContent = [(diag.platform === 'win32' ? 'Windows' : diag.platform) + ' ' + diag.arch, diag.webview ? 'WebView2 ' + diag.webview : 'Electron ' + diag.electron, '通知' + (diag.notifications ? '可用' : '不可用'), '数据目录：' + diag.dataPath].join(' · ');
        } catch (err) { toast('检查失败：' + err.message); }
        break;
      case 'openLogs':
        if (desktop) try { var errMsg = await desktop.openLogs(); if (errMsg) toast(errMsg); } catch (err) { toast(err.message); }
        break;
      case 'settings': openSettings(); break;
      case 'setClose': closeSettings(); break;
      case 'manageBackups': manageBackups(); break;
      case 'restoreSelected': restoreSelected(el.getAttribute('data-name')); break;
      case 'openData': if (desktop && !await desktop.openDataFolder()) toast('无法打开数据目录'); break;
      case 'import': $('fileInput').click(); break;
      case 'clear':
        if (await decide('清空全部番剧与观看记录？', '清空前会自动备份，可在设置中还原。', '清空记录') === 'ok') {
          var prevTasks = tasks;
          tasks = tasks.filter(function (x) { return !isAnimeRecord(x); });
          save(true); render();
          toast('已清空，可从设置中的自动备份还原', '撤销', function () { tasks = prevTasks; save(); render(); });
        }
        break;
    }
  });

  // 搜索与筛选
  $('q').addEventListener('input', function () { viewFilters.anime = this.value.trim(); rememberFilters(); updateFilterClear('anime'); renderCards(); });
  $('libStatus').addEventListener('change', function () {
    libStatus = this.value;
    if (libStatus && libStatus !== 'watching' && quickScope) quickScope = '';
    rememberFilters();
    render();
  });
  $('libQuarter').addEventListener('change', function () { libQuarter = this.value; rememberFilters(); updateFilterClear('anime'); renderCards(); });
  $('libSort').addEventListener('change', function () { libSort = this.value; rememberFilters(); renderCards(); });

  $('seaQuarter').addEventListener('change', function () { sea.quarter = this.value; loadSeason(); });
  $('seaQ').addEventListener('input', function () { sea.q = this.value.trim(); rememberFilters(); renderSeason(); });
  $('seaWeekday').addEventListener('change', function () { sea.weekday = this.value; rememberFilters(); renderSeason(); });
  $('seaHideAdded').addEventListener('change', function () { sea.hideAdded = this.checked; rememberFilters(); renderSeason(); });

  function saveSeasonSort() { settings.seasonSort = seaSort; settings.seasonDirection = seaDirection; save(); renderSeason(); }
  $('seaSort').addEventListener('change', function () { seaSort = this.value; saveSeasonSort(); });
  $('seaDirection').addEventListener('change', function () { seaDirection = this.value; saveSeasonSort(); });

  // 重复选项变化
  $('fRepType').addEventListener('change', renderRepOpts);
  $('fEndMode').addEventListener('change', updateEndFields);
  $('fRepOpts').addEventListener('input', updateSummary);
  $('fRepOpts').addEventListener('change', function () { if ($('fMonthMode')) renderRepOpts(); else updateSummary(); });
  $('fTitle').addEventListener('keydown', function (e) { if (e.key === 'Enter') saveTask(); });
  $('btnDelete').addEventListener('click', function () { if (editing && editing.task) deleteTask(editing.task.id); });
  function setSidebar(open) {
    $('sidebar').classList.toggle('show', open);
    $('btnSide').setAttribute('aria-expanded', String(open));
    if (open) $('btnSideClose').focus();
    else if ($('sidebar').contains(document.activeElement)) $('btnSide').focus();
  }
  $('sideScrim').addEventListener('click', function () { setSidebar(false); });
  $('btnSideClose').addEventListener('click', function () { setSidebar(false); });
  $('sidebar').addEventListener('click', function (e) {
    if ($('sidebar').classList.contains('show') && e.target.closest('button')) setSidebar(false);
  });
  window.matchMedia('(max-width: 1000px)').addEventListener('change', function () {
    if ($('sidebar').classList.contains('show')) setSidebar(false);
  });
  $('resScrim').addEventListener('click', closeResModal);
  $('scrim').addEventListener('click', closeDrawer);
  $('addScrim').addEventListener('click', closeAddModal);
  $('setScrim').addEventListener('click', closeSettings);
  $('fileInput').addEventListener('change', function () { if (this.files[0]) importJSON(this.files[0]); this.value = ''; });

  // 设置面板交互
  $('btnSide').addEventListener('click', function () { setSidebar(!$('sidebar').classList.contains('show')); });
  $('swWidget').addEventListener('change', function () {
    if (!desktop) return;
    var action = this.checked ? desktop.showWidget : desktop.hideWidget;
    action().then(refreshDesktopState)['catch'](function (e) { toast('设置失败：' + e.message); refreshDesktopState(); });
  });
  document.querySelectorAll('[data-set-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      var tab = b.getAttribute('data-set-tab');
      document.querySelectorAll('[data-set-tab]').forEach(function (x) {
        var on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-pressed', String(on));
      });
      document.querySelectorAll('[data-set-panel]').forEach(function (x) {
        x.classList.toggle('hidden', x.getAttribute('data-set-panel') !== tab);
      });
      document.querySelector('.settings-content').scrollTop = 0;
      if (tab === 'downloads') testDownload(false);
    });
  });
  $('opacityRange').addEventListener('input', function () {
    var v = Math.round(this.value);
    $('opacityVal').textContent = v + '%';
    if (desktop) desktop.setWidgetOpacity(v / 100);
  });
  $('swTop').addEventListener('change', function () {
    if (desktop) desktop.setWidgetTop(this.checked).then(refreshDesktopState);
  });
  $('swAuto').addEventListener('change', function () {
    if (!desktop) return;
    var on = this.checked, self = this;
    self.disabled = true;
    desktop.setAutostart(on).then(function (val) {
      refreshDesktopState();
      if (val !== on) return toast('无法修改开机自启，请检查 Windows 启动设置。');
      toast(val ? '登录 Windows 后，追番本会在后台启动' : '已关闭开机自启');
    })['catch'](function () { refreshDesktopState(); toast('无法修改开机自启'); })['finally'](function () { self.disabled = false; });
  });
  $('swDaily').addEventListener('change', function () {
    settings.dailySummary = this.checked; save(); applySettingsUI(); pushNotifySchedule();
    toast(this.checked ? ('已开启每日汇总通知（' + ($('dailyTime').value || '09:00') + '）') : '已关闭每日汇总通知');
  });
  $('dailyTime').addEventListener('change', function () {
    settings.summaryTime = this.value || '09:00'; save(); pushNotifySchedule();
    toast('每日汇总时间已设为 ' + settings.summaryTime);
  });
  $('swTz').addEventListener('change', function () {
    settings.tzConvert = this.checked; save(); applySettingsUI(); render();
    toast(this.checked ? '时间已按本地时区换算显示' : '时间按 yuc.wiki 原样（日本时间）显示');
  });
  [['swTray', 'closeToTray'], ['swDownloadNotify', 'downloadNotify'], ['swRssNotify', 'rssNotify']].forEach(function (pair) {
    $(pair[0]).addEventListener('change', function () {
      var payload = {}; payload[pair[1]] = this.checked;
      desktop?.setWindowAndAlerts(payload).then(refreshDesktopState, function (e) { toast(e.message); refreshDesktopState(); });
    });
  });
  $('swWatchSync').addEventListener('change', function () {
    settings.watchSync = this.checked; desktop?.watchHistory?.(this.checked); save(); applySettingsUI(); shelf?.refresh(true);
  });
  $('watchThreshold').addEventListener('change', function () {
    settings.watchPercent = Math.max(1, Math.min(100, Math.round(Number(this.value) || 90)));
    save(); applySettingsUI(); shelf?.refresh(true);
  });
  $('swAutoRss').addEventListener('change', function () {
    settings.autoRss = this.checked; save(); shelf?.refresh(true);
  });
  $('swAllowLan')?.addEventListener('change', function () {
    syncLanUI(this.checked);
    ++downloadStatusSeq;
    $('configStatus').textContent = '配置已修改，尚未保存';
  });
  ['downloadRoot', 'playExe', 'qbAddress', 'qbUser', 'qbPass'].forEach(function (id) {
    $(id)?.addEventListener('input', function () {
      ++downloadStatusSeq;
      $('configStatus').textContent = '路径已修改，尚未保存';
    });
  });
  $('swNotify').addEventListener('change', function () {
    if (!desktop || !desktop.setNotifyEnabled) return;
    desktop.setNotifyEnabled(this.checked).then(function (val) {
      refreshDesktopState();
      toast(val ? '已开启到点提醒（番剧更新时会弹出系统通知）' : '已关闭到点提醒');
    });
  });

  // 主题（联动原生窗口标题栏与托盘菜单）
  function applyTheme() {
    var theme = settings.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : (settings.theme === 'dark' ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
    document.querySelectorAll('[data-theme-choice]').forEach(function (b) {
      var selected = b.dataset.themeChoice === (settings.theme || 'light');
      b.classList.toggle('on', selected);
      b.setAttribute('aria-pressed', String(selected));
    });
    desktop?.setTheme?.(theme === 'dark');
  }
  document.querySelectorAll('[data-theme-choice]').forEach(function (b) {
    b.addEventListener('click', function () {
      settings.theme = b.dataset.themeChoice;
      applyTheme();
      save();
    });
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (settings.theme === 'system') applyTheme();
  });
  applyTheme();

  function switchView(view) {
    var changed = state.view !== view;
    state.view = view;
    render();
    if (changed) document.querySelector('.main').scrollTop = 0;
  }

  // 快捷键
  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    var typing = (tag === 'input' || tag === 'textarea' || tag === 'select');
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      if (document.querySelector(':is(.lib-actions,#seasonView) :popover-open')) return;
      e.preventDefault();
      if (!$('setModal').classList.contains('hidden')) { closeSettings(); return; }
      if (!$('addModal').classList.contains('hidden')) { closeAddModal(); return; }
      if (!$('resModal').classList.contains('hidden')) { closeResModal(); return; }
      if (!$('drawer').classList.contains('hidden')) { closeDrawer(); return; }
      if ($('sidebar').classList.contains('show')) { setSidebar(false); return; }
      if (['q', 'seaQ'].indexOf(e.target.id) >= 0 && e.target.value) { clearViewFilter(e.target.id); return; }
      if (document.activeElement) document.activeElement.blur();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f' && !searchOverlayOpen()) {
      var search = currentFilterInput();
      if (search) { e.preventDefault(); search.focus(); search.select(); }
      return;
    }
    if (typing || searchOverlayOpen() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if ((e.key === '/' || e.key === '／') && !searchOverlayOpen()) {
      var currentSearch = currentFilterInput();
      if (currentSearch) { e.preventDefault(); currentSearch.focus(); }
      return;
    }
    if (e.key === '1') switchView('anime');
    if (e.key === '2') switchView('season');
    if (e.key === '3' || e.key === '4') switchView('tags');
  });

  // 跨日或到达放送时间时刷新（窗口隐藏时暂停轮询，恢复可见时立即检查）
  var lastAirCounts = '';
  function checkAirRollover() {
    if (document.hidden) return;
    var t = todayStr();
    var counts = mediaTasks().map(function (x) { return x.id + ':' + airedCount(x); }).join('|');
    if (state.view === 'season') counts += '|' + sea.items.map(function (it) { return seasonAired(it, sea.quarter); }).join(',');
    if (t !== state._d || counts !== lastAirCounts) {
      state._d = t; lastAirCounts = counts; render();
    }
  }
  setInterval(checkAirRollover, 15000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) checkAirRollover();
  });

  var shelf;
  boot();
})();
