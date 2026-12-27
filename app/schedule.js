// 主窗口、桌面小组件与测试共用的日期 / 时区 / 循环排期引擎。
var Schedule = (function () {
  'use strict';

  var WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var a = s.split('-'); return new Date(+a[0], +a[1] - 1, +a[2]); }
  function todayStr() { return ymd(new Date()); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function diffDays(a, b) { return Math.round((parseYmd(b) - parseYmd(a)) / 86400000); }
  function monStart(s) { var d = parseYmd(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); }
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }

  // 与 air-count.js 协同：浏览器里优先复用全局实现，Node 环境下提供等价兜底。
  function animeCheck(t) {
    if (typeof isAnimeRecord === 'function') return isAnimeRecord(t);
    if (!t || t.kind !== 'media') return false;
    var m = t.media;
    if (!m || !m.type) return !m || (m.unit !== '卷' && m.unit !== '章');
    return ['动画', '番剧', '动漫', 'anime'].indexOf(m.type) >= 0;
  }
  function onScheduleCheck(t) {
    if (typeof onAnimeSchedule === 'function') return onAnimeSchedule(t);
    return animeCheck(t) && !t.hideInWidget && (!t.media || !t.media.status || t.media.status === 'watching');
  }
  function pausedCheck(t, ds) {
    if (typeof isPausedAirDate === 'function') return isPausedAirDate(t, ds);
    return !!(t && t.kind === 'media' && t.media && t.media.pauseFrom && t.media.pauseTo &&
      ds >= t.media.pauseFrom && ds <= t.media.pauseTo);
  }

  // 日本放送时间 (JST, UTC+9) 与本地时间的分钟差（中国 UTC+8 为 60）。
  function tzShiftMin() { return 540 + new Date().getTimezoneOffset(); }

  function dispTime(s, tzConvert) {
    if (!s) return '';
    if (tzConvert === false) return s;
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(s));
    if (!m) return s;
    var total = (+m[1]) * 60 + (+m[2]) - tzShiftMin();
    total = ((total % 1440) + 1440) % 1440;
    return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
  }

  function localDateTime(dateStr, timeStr, tzConvert) {
    if (!timeStr) return { date: dateStr, time: '' };
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr));
    var h = m ? +m[1] : +String(timeStr).slice(0, 2);
    var min = m ? +m[2] : +String(timeStr).slice(3, 5);
    var d = parseYmd(dateStr);
    var shift = tzConvert === false ? 0 : tzShiftMin();
    d.setMinutes(d.getMinutes() + h * 60 + min - shift);
    return { date: ymd(d), time: pad(d.getHours()) + pad(d.getMinutes()) };
  }

  // 将显示的本地日历日反推回原始排期放送日（处理时区跨日与 24:00+ 的 airDayOffset）。
  function sourceDay(t, date, tzConvert) {
    var m = t && t.time ? /^(\d{1,2}):(\d{2})$/.exec(String(t.time)) : null;
    var shift = m && tzConvert !== false ? Math.floor(((+m[1]) * 60 + (+m[2]) - tzShiftMin()) / 1440) : 0;
    return addDays(date, -shift - (t && t.media && t.media.airDayOffset === 1 ? 1 : 0));
  }

  function isRep(t) { return !!(t && t.repeat && t.repeat.type && t.repeat.type !== 'none'); }
  function isDone(t, d) { return isRep(t) ? (t.doneDates || []).indexOf(d) >= 0 : !!(t && t.done); }

  function nthWeekday(y, m, wd, ord) {
    var d;
    if (ord === -1) {
      d = new Date(y, m + 1, 0);
      while (d.getDay() !== wd) d.setDate(d.getDate() - 1);
      return ymd(d);
    }
    d = new Date(y, m, 1);
    while (d.getDay() !== wd) d.setDate(d.getDate() + 1);
    d.setDate(d.getDate() + (ord - 1) * 7);
    return d.getMonth() === m ? ymd(d) : null;
  }

  // 最后一话的播出日（话数未知则返回空）。
  function mediaLastAirDate(t) {
    var m = t && t.media;
    if (!m || !m.startDate || !(m.total > 0)) return '';
    var step = Math.max(1, m.weeks || 1) * 7;
    var d = addDays(m.startDate, (m.total - 1) * step);
    if (m.pauseFrom && m.pauseTo) {
      var pd = Math.floor((parseYmd(m.pauseTo) - parseYmd(m.pauseFrom)) / 86400000) + 1;
      if (pd > 0) d = addDays(d, pd);
    }
    return d;
  }

  function airingFinished(t) {
    var end = mediaLastAirDate(t);
    return !!end && todayStr() > end;
  }

  // 返回 [from, to] 区间内该任务出现的所有日期（YYYY-MM-DD 字符串数组，升序）。
  function occurrencesInRange(t, from, to) {
    var r = (t && t.repeat) || { type: 'none' }, out = [], start = t && t.date;
    if (!start) return [];
    if (!isRep(t)) { return (start >= from && start <= to) ? [start] : []; }
    if (animeCheck(t)) {
      var _end = mediaLastAirDate(t);
      if (_end && _end < to) to = _end;
      if (to < from) return [];
    }
    var until = (r.endMode === 'until' && r.until) ? r.until : null;
    var limit = (until && until < to) ? until : to;
    var iv = Math.max(1, r.interval || 1), n = 0;
    var stop = (r.endMode === 'count' && r.count > 0) ? r.count : Infinity;
    function take(ds) {
      if (ds < start) return false;
      if (until && ds > until) return true;
      if (pausedCheck(t, ds)) return false;
      n++;
      if (n > stop) return true;
      if (ds >= from && ds <= to) out.push(ds);
      return false;
    }
    var guard = 0, cur, ds, i, wds, ws, next;

    if (r.type === 'daily' || r.type === 'weekday') {
      cur = start;
      while (cur <= limit && guard++ < 8000) {
        if (r.type === 'weekday') {
          var w = parseYmd(cur).getDay();
          if (w >= 1 && w <= 5 && take(cur)) break;
        } else if (take(cur)) break;
        cur = addDays(cur, iv);
      }
      return out;
    }
    if (r.type === 'weekly') {
      wds = (r.weekdays && r.weekdays.length)
        ? r.weekdays.slice().sort(function (a, b) { return (a + 6) % 7 - (b + 6) % 7; })
        : [parseYmd(start).getDay()];
      ws = monStart(start);
      while (guard++ < 3000) {
        for (i = 0; i < wds.length; i++) {
          ds = addDays(ws, (wds[i] + 6) % 7);
          if (ds < start || ds > limit) continue;
          if (take(ds)) return out;
        }
        next = addDays(ws, 7 * iv);
        if (next > limit) break;
        ws = next;
      }
      return out;
    }
    if (r.type === 'monthly') {
      var sd = parseYmd(start), y = sd.getFullYear(), m = sd.getMonth();
      while (guard++ < 2000) {
        if (r.monthMode === 'weekday') { ds = nthWeekday(y, m, r.weekday, r.ordinal || 1); }
        else { ds = ymd(new Date(y, m, Math.min(r.monthDay || sd.getDate(), daysInMonth(y, m)))); }
        if (ds && ds >= start) {
          if (ds > limit) break;
          if (take(ds)) break;
        }
        m += iv; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
        if (new Date(y, m, 1) > parseYmd(limit)) break;
      }
      return out;
    }
    if (r.type === 'yearly') {
      var sy = parseYmd(start), yy = sy.getFullYear();
      while (guard++ < 400) {
        ds = ymd(new Date(yy, sy.getMonth(), Math.min(sy.getDate(), daysInMonth(yy, sy.getMonth()))));
        if (ds >= start) { if (ds > limit) break; if (take(ds)) break; }
        yy += iv;
        if (yy > parseYmd(limit).getFullYear() + 1) break;
      }
      return out;
    }
    return out;
  }

  function repText(r) {
    if (!r || !r.type || r.type === 'none') return '';
    var iv = r.interval || 1, s = '';
    if (r.type === 'daily') s = iv === 1 ? '每天' : '每 ' + iv + ' 天';
    else if (r.type === 'weekday') s = '每个工作日';
    else if (r.type === 'weekly') {
      var w = (r.weekdays && r.weekdays.length)
        ? r.weekdays.slice().sort(function (a, b) { return (a + 6) % 7 - (b + 6) % 7; }).map(function (x) { return WD[x]; }).join('、')
        : '';
      s = iv === 1 ? '每周 ' + w : '每 ' + iv + ' 周 ' + w;
    }
    else if (r.type === 'monthly') {
      if (r.monthMode === 'weekday') {
        var ord = { 1: '第一个', 2: '第二个', 3: '第三个', 4: '第四个', '-1': '最后一个' }[String(r.ordinal || 1)];
        s = iv === 1 ? '每月' + ord + WD[r.weekday] : '每 ' + iv + ' 月' + ord + WD[r.weekday];
      } else {
        s = iv === 1 ? '每月 ' + r.monthDay + ' 号' : '每 ' + iv + ' 月的 ' + r.monthDay + ' 号';
      }
    }
    else if (r.type === 'yearly') s = iv === 1 ? '每年' : '每 ' + iv + ' 年';
    if (r.endMode === 'count' && r.count) s += '（共 ' + r.count + ' 次）';
    if (r.endMode === 'until' && r.until) s += '（至 ' + r.until + '）';
    return s;
  }

  function scheduledItems(tasks, today, tzConvert) {
    var items = [];
    if (!Array.isArray(tasks)) return items;
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      if (!onScheduleCheck(t) || (t.media && t.media.feedUid && !t.time && !isRep(t))) continue;
      var date = sourceDay(t, today, tzConvert);
      if (occurrencesInRange(t, date, date).length) items.push({ t: t, date: date });
    }
    return items.sort(function (a, b) {
      return (dispTime(a.t.time, tzConvert) || '99:99').localeCompare(dispTime(b.t.time, tzConvert) || '99:99');
    });
  }

  return {
    WD: WD,
    pad: pad,
    ymd: ymd,
    parseYmd: parseYmd,
    todayStr: todayStr,
    addDays: addDays,
    diffDays: diffDays,
    monStart: monStart,
    daysInMonth: daysInMonth,
    tzShiftMin: tzShiftMin,
    dispTime: dispTime,
    localDateTime: localDateTime,
    sourceDay: sourceDay,
    isRep: isRep,
    isDone: isDone,
    nthWeekday: nthWeekday,
    mediaLastAirDate: mediaLastAirDate,
    airingFinished: airingFinished,
    occurrencesInRange: occurrencesInRange,
    repText: repText,
    scheduledItems: scheduledItems
  };
})();
if (typeof window !== 'undefined') window.Schedule = Schedule;
if (typeof module !== 'undefined') module.exports = Schedule;
