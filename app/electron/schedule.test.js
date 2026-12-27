const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Schedule = require('../schedule');

test('basic date helpers, weekday math and nthWeekday', () => {
  assert.deepEqual(Schedule.WD, ['周日', '周一', '周二', '周三', '周四', '周五', '周六']);
  assert.equal(Schedule.pad(3), '03');
  assert.equal(Schedule.pad(12), '12');
  assert.equal(Schedule.ymd(new Date(2026, 3, 5)), '2026-04-05');
  assert.equal(Schedule.ymd(Schedule.parseYmd('2026-04-05')), '2026-04-05');
  assert.match(Schedule.todayStr(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(Schedule.addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(Schedule.addDays('2025-02-28', 1), '2025-03-01');
  assert.equal(Schedule.addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(Schedule.diffDays('2026-04-01', '2026-04-15'), 14);
  assert.equal(Schedule.diffDays('2026-04-15', '2026-04-01'), -14);
  // 2026-04-06 is Monday, 2026-04-12 is Sunday
  assert.equal(Schedule.monStart('2026-04-06'), '2026-04-06');
  assert.equal(Schedule.monStart('2026-04-09'), '2026-04-06');
  assert.equal(Schedule.monStart('2026-04-12'), '2026-04-06');
  assert.equal(Schedule.daysInMonth(2024, 1), 29);
  assert.equal(Schedule.daysInMonth(2026, 1), 28);
  assert.equal(Schedule.daysInMonth(2026, 3), 30);
  // April 2026: 1st is Wednesday
  assert.equal(Schedule.nthWeekday(2026, 3, 3, 1), '2026-04-01');
  assert.equal(Schedule.nthWeekday(2026, 3, 3, 5), '2026-04-29');
  assert.equal(Schedule.nthWeekday(2026, 3, 1, 5), null);
  assert.equal(Schedule.nthWeekday(2026, 3, 4, -1), '2026-04-30');
});

test('mediaLastAirDate and airingFinished handle cadence, pauses and unknown totals', () => {
  const standard = {
    kind: 'media',
    media: { startDate: '2026-04-04', total: 12, weeks: 1 }
  };
  assert.equal(Schedule.mediaLastAirDate(standard), '2026-06-20');

  const biweekly = {
    kind: 'media',
    media: { startDate: '2026-04-04', total: 4, weeks: 2 }
  };
  assert.equal(Schedule.mediaLastAirDate(biweekly), '2026-05-16');

  // 7-day inclusive pause extends final air date by 7 days
  const paused = {
    kind: 'media',
    media: { startDate: '2026-04-04', total: 12, weeks: 1, pauseFrom: '2026-05-01', pauseTo: '2026-05-07' }
  };
  assert.equal(Schedule.mediaLastAirDate(paused), '2026-06-27');

  assert.equal(Schedule.mediaLastAirDate({ kind: 'media', media: { startDate: '2026-04-04', total: 0 } }), '');
  assert.equal(Schedule.mediaLastAirDate({ kind: 'media', media: { startDate: '', total: 12 } }), '');

  assert.equal(Schedule.airingFinished({ kind: 'media', media: { startDate: '2020-01-01', total: 12 } }), true);
  assert.equal(Schedule.airingFinished({ kind: 'media', media: { startDate: '2099-01-01', total: 12 } }), false);
  assert.equal(Schedule.airingFinished({ kind: 'media', media: { startDate: '2020-01-01', total: 0 } }), false);
});

test('occurrencesInRange covers daily, weekday, weekly, monthly, yearly, clamping and pause exclusion', () => {
  // Non-repeating
  const single = { date: '2026-04-10', repeat: { type: 'none' } };
  assert.equal(Schedule.isRep(single), false);
  assert.deepEqual(Schedule.occurrencesInRange(single, '2026-04-01', '2026-04-30'), ['2026-04-10']);
  assert.deepEqual(Schedule.occurrencesInRange(single, '2026-04-11', '2026-04-30'), []);

  // Daily with interval + count
  const daily = { date: '2026-04-01', repeat: { type: 'daily', interval: 2, endMode: 'count', count: 3 } };
  assert.deepEqual(Schedule.occurrencesInRange(daily, '2026-04-01', '2026-04-20'), ['2026-04-01', '2026-04-03', '2026-04-05']);

  // Weekday skips Saturday (2026-04-04) & Sunday (2026-04-05)
  const weekday = { date: '2026-04-03', repeat: { type: 'weekday', interval: 1, endMode: 'until', until: '2026-04-07' } };
  assert.deepEqual(Schedule.occurrencesInRange(weekday, '2026-04-01', '2026-04-10'), ['2026-04-03', '2026-04-06', '2026-04-07']);

  // Weekly with unsorted weekdays [0, 3] and interval 2
  const weekly = { date: '2026-04-01', repeat: { type: 'weekly', interval: 2, weekdays: [0, 3], endMode: 'never' } };
  assert.deepEqual(Schedule.occurrencesInRange(weekly, '2026-04-01', '2026-04-26'), [
    '2026-04-01', '2026-04-05', '2026-04-15', '2026-04-19'
  ]);

  // Monthly by day clamps 31st to Feb 28 / Apr 30
  const monthlyDay = { date: '2026-01-31', repeat: { type: 'monthly', interval: 1, monthMode: 'day', monthDay: 31, endMode: 'count', count: 4 } };
  assert.deepEqual(Schedule.occurrencesInRange(monthlyDay, '2026-01-01', '2026-06-01'), [
    '2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'
  ]);

  // Monthly by last Friday
  const monthlyWd = { date: '2026-04-01', repeat: { type: 'monthly', interval: 1, monthMode: 'weekday', weekday: 5, ordinal: -1, endMode: 'count', count: 2 } };
  assert.deepEqual(Schedule.occurrencesInRange(monthlyWd, '2026-04-01', '2026-06-30'), ['2026-04-24', '2026-05-29']);

  // Yearly from leap day Feb 29
  const yearly = { date: '2024-02-29', repeat: { type: 'yearly', interval: 1, endMode: 'count', count: 3 } };
  assert.deepEqual(Schedule.occurrencesInRange(yearly, '2024-01-01', '2027-01-01'), ['2024-02-29', '2025-02-28', '2026-02-28']);

  // Anime mediaLastAirDate clamping + pauseFrom/pauseTo exclusion (paused date skipped & does not consume episode count)
  const anime = {
    kind: 'media',
    date: '2026-04-04',
    repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 4 },
    media: {
      type: '动画',
      status: 'watching',
      startDate: '2026-04-04',
      total: 4,
      weeks: 1,
      pauseFrom: '2026-04-15',
      pauseTo: '2026-04-21'
    }
  };
  // Saturdays: Apr 4 (ep1), Apr 11 (ep2), Apr 18 (PAUSED), Apr 25 (ep3), May 2 (ep4); lastAirDate = Apr 25 + 7 = May 2
  assert.equal(Schedule.mediaLastAirDate(anime), '2026-05-02');
  assert.deepEqual(Schedule.occurrencesInRange(anime, '2026-04-01', '2026-06-01'), [
    '2026-04-04', '2026-04-11', '2026-04-25', '2026-05-02'
  ]);

  // Even with endMode 'never', anime occurrences clamp to mediaLastAirDate
  const unboundedAnime = {
    kind: 'media',
    date: '2026-04-04',
    repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'never' },
    media: { type: '动画', status: 'watching', startDate: '2026-04-04', total: 3, weeks: 1 }
  };
  assert.deepEqual(Schedule.occurrencesInRange(unboundedAnime, '2026-04-01', '2026-06-01'), [
    '2026-04-04', '2026-04-11', '2026-04-18'
  ]);
});

test('dispTime, localDateTime and sourceDay convert JST accurately across timezones', (t) => {
  const origOffset = Date.prototype.getTimezoneOffset;
  t.after(() => { Date.prototype.getTimezoneOffset = origOffset; });

  // Simulate China Standard Time (UTC+8 => getTimezoneOffset() === -480 => tzShiftMin() === 60)
  Date.prototype.getTimezoneOffset = () => -480;
  assert.equal(Schedule.tzShiftMin(), 60);
  assert.equal(Schedule.dispTime('23:00'), '22:00');
  assert.equal(Schedule.dispTime('00:30'), '23:30');
  assert.equal(Schedule.dispTime('00:30', false), '00:30');
  assert.equal(Schedule.dispTime(''), '');
  assert.deepEqual(Schedule.localDateTime('2026-04-05', '00:30'), { date: '2026-04-04', time: '2330' });
  assert.deepEqual(Schedule.localDateTime('2026-04-05', '00:30', false), { date: '2026-04-05', time: '0030' });
  assert.deepEqual(Schedule.localDateTime('2026-04-05', ''), { date: '2026-04-05', time: '' });

  // Regular Saturday 00:30 JST appears on Friday local calendar -> sourceDay maps Friday back to Saturday
  assert.equal(Schedule.sourceDay({ time: '00:30', media: {} }, '2026-04-03', true), '2026-04-04');
  // Saturday 24:30 JST (stored as Saturday + time 00:30 + airDayOffset 1) = Saturday 23:30 CST -> maps back to Saturday
  assert.equal(Schedule.sourceDay({ time: '00:30', media: { airDayOffset: 1 } }, '2026-04-04', true), '2026-04-04');
  // Saturday 25:30 JST (stored as Saturday + time 01:30 + airDayOffset 1) = Sunday 00:30 CST -> maps Sunday back to Saturday
  assert.equal(Schedule.sourceDay({ time: '01:30', media: { airDayOffset: 1 } }, '2026-04-05', true), '2026-04-04');
  // With tzConvert disabled, only airDayOffset shifts sourceDay
  assert.equal(Schedule.sourceDay({ time: '00:30', media: { airDayOffset: 1 } }, '2026-04-05', false), '2026-04-04');
  assert.equal(Schedule.sourceDay({ time: '00:30', media: {} }, '2026-04-05', false), '2026-04-05');

  // Simulate JST (UTC+9 => getTimezoneOffset() === -540 => tzShiftMin() === 0)
  Date.prototype.getTimezoneOffset = () => -540;
  assert.equal(Schedule.tzShiftMin(), 0);
  assert.equal(Schedule.dispTime('00:30'), '00:30');
  assert.equal(Schedule.sourceDay({ time: '00:30', media: { airDayOffset: 1 } }, '2026-04-05', true), '2026-04-04');

  // Simulate EST (UTC-5 => getTimezoneOffset() === 300 => tzShiftMin() === 840)
  Date.prototype.getTimezoneOffset = () => 300;
  assert.equal(Schedule.tzShiftMin(), 840);
  assert.equal(Schedule.dispTime('01:00'), '11:00');
  assert.deepEqual(Schedule.localDateTime('2026-04-05', '01:00'), { date: '2026-04-04', time: '1100' });
});

test('repText formats all repeat modes and end conditions', () => {
  assert.equal(Schedule.repText(null), '');
  assert.equal(Schedule.repText({ type: 'none' }), '');
  assert.equal(Schedule.repText({ type: 'daily', interval: 1 }), '每天');
  assert.equal(Schedule.repText({ type: 'daily', interval: 3, endMode: 'count', count: 5 }), '每 3 天（共 5 次）');
  assert.equal(Schedule.repText({ type: 'weekday' }), '每个工作日');
  assert.equal(Schedule.repText({ type: 'weekly', interval: 1, weekdays: [0, 3, 1] }), '每周 周一、周三、周日');
  assert.equal(Schedule.repText({ type: 'weekly', interval: 2, weekdays: [6], endMode: 'until', until: '2026-06-30' }), '每 2 周 周六（至 2026-06-30）');
  assert.equal(Schedule.repText({ type: 'monthly', interval: 1, monthMode: 'day', monthDay: 15 }), '每月 15 号');
  assert.equal(Schedule.repText({ type: 'monthly', interval: 2, monthMode: 'day', monthDay: 15 }), '每 2 月的 15 号');
  assert.equal(Schedule.repText({ type: 'monthly', interval: 1, monthMode: 'weekday', weekday: 5, ordinal: -1 }), '每月最后一个周五');
  assert.equal(Schedule.repText({ type: 'monthly', interval: 3, monthMode: 'weekday', weekday: 1, ordinal: 2 }), '每 3 月第二个周一');
  assert.equal(Schedule.repText({ type: 'yearly', interval: 1 }), '每年');
  assert.equal(Schedule.repText({ type: 'yearly', interval: 2 }), '每 2 年');
});

test('scheduledItems filters, applies tz/airDayOffset and sorts by display time', (t) => {
  const origOffset = Date.prototype.getTimezoneOffset;
  t.after(() => { Date.prototype.getTimezoneOffset = origOffset; });
  Date.prototype.getTimezoneOffset = () => -480; // UTC+8

  const tasks = [
    // Saturday 23:00 JST -> Saturday 22:00 CST
    {
      id: 'late', title: '晚间番', kind: 'media', date: '2026-04-04', time: '23:00',
      repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 12 },
      media: { type: '动画', status: 'watching', startDate: '2026-04-04', total: 12 }
    },
    // Saturday 19:00 JST -> Saturday 18:00 CST (should sort before late)
    {
      id: 'early', title: '傍晚番', kind: 'media', date: '2026-04-04', time: '19:00',
      repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 12 },
      media: { type: '动画', status: 'watching', startDate: '2026-04-04', total: 12 }
    },
    // Saturday 24:30 JST (airDayOffset=1) -> Saturday 23:30 CST (should sort after late)
    {
      id: 'midnight', title: '深夜番', kind: 'media', date: '2026-04-04', time: '00:30',
      repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 12 },
      media: { type: '动画', status: 'watching', startDate: '2026-04-04', total: 12, airDayOffset: 1 }
    },
    // Hidden in widget -> excluded
    {
      id: 'hidden', title: '隐藏番', kind: 'media', date: '2026-04-04', time: '18:00', hideInWidget: true,
      repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 12 },
      media: { type: '动画', status: 'watching', startDate: '2026-04-04', total: 12 }
    },
    // Completed anime -> excluded
    {
      id: 'done', title: '已看完', kind: 'media', date: '2026-04-04', time: '18:00',
      repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 12 },
      media: { type: '动画', status: 'done', startDate: '2026-04-04', total: 12 }
    },
    // Non-anime manga -> excluded
    {
      id: 'manga', title: '漫画', kind: 'media', date: '2026-04-04', time: '18:00',
      repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 12 },
      media: { type: '漫画', status: 'watching', startDate: '2026-04-04', total: 12 }
    },
    // RSS-only without time or repeat -> excluded
    {
      id: 'rssOnly', title: 'RSS直连', kind: 'media', date: '2026-04-04', time: '',
      repeat: { type: 'none' },
      media: { type: '动画', status: 'watching', feedUid: 'feed-1' }
    }
  ];

  const items = Schedule.scheduledItems(tasks, '2026-04-04', true);
  assert.deepEqual(items.map(x => x.t.id), ['early', 'late', 'midnight']);
  assert.deepEqual(items.map(x => x.date), ['2026-04-04', '2026-04-04', '2026-04-04']);

  // isDone checks repeating vs non-repeating
  assert.equal(Schedule.isDone({ done: true }, '2026-04-04'), true);
  assert.equal(Schedule.isDone({ repeat: { type: 'weekly' }, doneDates: ['2026-04-04'] }, '2026-04-04'), true);
  assert.equal(Schedule.isDone({ repeat: { type: 'weekly' }, doneDates: ['2026-04-04'] }, '2026-04-11'), false);
});

test('schedule.js loads cleanly in browser-like global context alongside air-count.js', () => {
  const airSrc = fs.readFileSync(path.join(__dirname, '../air-count.js'), 'utf8');
  const schSrc = fs.readFileSync(path.join(__dirname, '../schedule.js'), 'utf8');
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(airSrc + '\n' + schSrc, ctx);

  assert.equal(typeof ctx.isPausedAirDate, 'function');
  assert.equal(typeof ctx.onAnimeSchedule, 'function');
  assert.equal(ctx.Schedule, ctx.window.Schedule);
  assert.equal(typeof ctx.window.Schedule.occurrencesInRange, 'function');
  assert.equal(typeof ctx.window.Schedule.scheduledItems, 'function');

  const task = {
    id: 'browser-test',
    kind: 'media',
    date: '2026-04-04',
    time: '20:00',
    repeat: { type: 'weekly', interval: 1, weekdays: [6], endMode: 'count', count: 3 },
    media: { type: '动画', status: 'watching', startDate: '2026-04-04', total: 3, pauseFrom: '2026-04-08', pauseTo: '2026-04-14' }
  };
  assert.deepEqual(Array.from(ctx.window.Schedule.occurrencesInRange(task, '2026-04-01', '2026-05-01')), [
    '2026-04-04', '2026-04-18', '2026-04-25'
  ]);
  assert.equal(ctx.window.Schedule.scheduledItems([task], '2026-04-11', false).length, 0);
  assert.equal(ctx.window.Schedule.scheduledItems([task], '2026-04-18', false).length, 1);
});

test('widget.html integrates air-count.js + schedule.js, dark mode tokens and download progress', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../widget.html'), 'utf8');
  assert.match(html, /<script src="air-count\.js"><\/script>\s*<script src="schedule\.js"><\/script>/);
  assert.match(html, /color-scheme:\s*light/);
  assert.match(html, /color-scheme:\s*dark/);
  assert.match(html, /body\s*\{[^}]*color:\s*var\(--text\)/);
  assert.doesNotMatch(html, /body\s*\{[^}]*color:\s*#1a2e28/i);
  assert.match(html, /class="hd"/);
  assert.match(html, /class="r"/);

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'inline script should exist in widget.html');

  const els = {};
  const makeEl = (id) => ({
    id,
    textContent: '',
    innerHTML: '',
    title: '',
    dataset: {},
    style: { setProperty() {} },
    classList: { _s: new Set(), toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); } },
    addEventListener() {},
    setAttribute(k, v) { this['@' + k] = v; },
    querySelector() { return null; }
  });
  for (const id of ['dateLine', 'btnOpacity', 'btnTop', 'btnMain', 'btnClose', 'readyCount', 'ready', 'jobCount', 'jobs', 'todayCount', 'list', 'tomTxt', 'ovTxt', 'wkTxt']) {
    els[id] = makeEl(id);
  }
  const docEl = makeEl('html');
  const body = makeEl('body');
  const mediaListeners = [];
  const darkMedia = { matches: true, addEventListener(ev, fn) { if (ev === 'change') mediaListeners.push(fn); } };
  let libCb = null;
  const desktop = {
    isDesktop: true,
    load: () => Promise.resolve({
      tasks: [{
        id: 'demo', title: '测试番剧', kind: 'media', date: Schedule.todayStr(), time: '19:00',
        repeat: { type: 'daily', interval: 1, endMode: 'count', count: 5 },
        media: { type: '动画', status: 'watching', startDate: Schedule.todayStr(), total: 5 }
      }],
      settings: { theme: 'system', tzConvert: true }
    }),
    onLibrary: (cb) => { libCb = cb; },
    librarySummary: () => Promise.resolve({
      online: true,
      ready: [{ title: '测试番剧', ep: 1, file: 'a.mp4' }],
      jobs: [{ title: '测试番剧', ep: 2, state: '下载中', percent: 68 }]
    }),
    getState: () => Promise.resolve({ alwaysOnTop: true, opacity: 0.9 })
  };

  const ctx = vm.createContext({
    console,
    setInterval: () => 0,
    window: {
      desktop,
      matchMedia: () => darkMedia,
      addEventListener() {}
    },
    document: {
      documentElement: docEl,
      body,
      getElementById: (id) => els[id] || null,
      querySelector: () => makeEl('q')
    }
  });
  ctx.window.window = ctx.window;

  const airSrc = fs.readFileSync(path.join(__dirname, '../air-count.js'), 'utf8');
  const schSrc = fs.readFileSync(path.join(__dirname, '../schedule.js'), 'utf8');
  vm.runInContext(airSrc + '\n' + schSrc + '\n' + scriptMatch[1], ctx);

  await new Promise((r) => setImmediate(r));
  assert.equal(docEl['@data-theme'], 'dark');
  assert.equal(els.readyCount.textContent, 1);
  assert.equal(els.jobCount.textContent, 1);
  assert.equal(els.todayCount.textContent, 1);
  assert.match(els.jobs.innerHTML, /68%/);
  assert.match(els.ready.innerHTML, /第 1 话/);
  assert.match(els.list.innerHTML, /测试番剧/);

  // Live OS light/dark theme switch when settings.theme === 'system'
  darkMedia.matches = false;
  for (const fn of mediaListeners) fn({ matches: false });
  assert.equal(docEl['@data-theme'], 'light');
  assert.equal(typeof libCb, 'function');
});
