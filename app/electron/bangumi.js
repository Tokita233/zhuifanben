// Bangumi（番组计划 https://api.bgm.tv）开放 API 客户端
// 用于中文番剧检索、每周每日放送表浏览，以及中文标题的资料补全。
const fs = require('fs');
const path = require('path');
const net = require('./netproxy');
const ag = require('./ag');

const BASE = 'https://api.bgm.tv';
const UA = 'Zhuifanben/3.1.1 (https://github.com/Tokita233/zhuifanben)';
const CALENDAR_TTL_MS = 30 * 60 * 1000;

function httpsUrl(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  if (s.startsWith('//')) return 'https:' + s;
  return s.replace(/^http:\/\/(lain\.bgm\.tv|bgm\.tv|bangumi\.tv)/i, 'https://$1');
}

function pickCover(item) {
  const imgs = item && item.images && typeof item.images === 'object' ? item.images : {};
  return httpsUrl(imgs.common || imgs.large || imgs.medium || item?.image || imgs.small || '');
}

function pickGenres(item) {
  const out = [];
  const seen = new Set();
  const skip = new Set(['TV', 'OVA', 'WEB', '剧场版', '日本', '中国', '欧美', '动画', '原创', '漫画改', '轻小说改', '游戏改']);
  const push = (name) => {
    const t = String(name || '').trim();
    if (!t || t.length > 10 || /^\d{4}/.test(t) || skip.has(t) || seen.has(t)) return;
    seen.add(t);
    out.push(t);
  };
  if (Array.isArray(item?.meta_tags)) item.meta_tags.forEach(push);
  if (Array.isArray(item?.tags)) {
    item.tags.slice(0, 12).forEach((x) => push(typeof x === 'string' ? x : x && x.name));
  }
  return out.slice(0, 5);
}

function normalizeSubject(item, weekday) {
  if (!item || typeof item !== 'object') return null;
  const id = Number(item.id) || 0;
  const cn = String(item.name_cn || '').trim();
  const native = String(item.name || '').trim();
  const title = cn || native;
  if (!title) return null;
  const eps = Number(item.total_episodes) || Number(item.eps) || Number(item.eps_count) || 0;
  const score = Number(item.rating && item.rating.score) || Number(item.score) || 0;
  const rank = Number(item.rating && item.rating.rank) || Number(item.rank) || 0;
  const rawDate = String(item.date || item.air_date || '').trim();
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';
  const summary = String(item.summary || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const aliases = Array.from(new Set([cn, native].filter(Boolean)));
  const out = {
    id,
    source: 'bangumi',
    title,
    cn,
    native,
    romaji: '',
    english: '',
    startDate,
    episodes: eps > 0 ? eps : 0,
    score: score > 0 ? Math.round(score * 10) / 10 : 0,
    rank: rank > 0 ? rank : 0,
    platform: String(item.platform || '').trim(),
    cover: pickCover(item),
    summary,
    genres: pickGenres(item),
    aliases,
    url: id > 0 ? 'https://bgm.tv/subject/' + id : httpsUrl(item.url)
  };
  if (Number.isInteger(weekday) && weekday >= 0 && weekday <= 6) {
    out.weekday = weekday;
  } else if (Number.isInteger(item.air_weekday) && item.air_weekday >= 1 && item.air_weekday <= 7) {
    out.weekday = item.air_weekday % 7;
  }
  return out;
}

async function apiPost(pathname, bodyObj, timeoutMs) {
  const res = await net.request(BASE + pathname, {
    method: 'POST',
    timeoutMs: timeoutMs || 12000,
    accept: 'application/json',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify(bodyObj)
  });
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  try {
    return JSON.parse(res.body.toString('utf8'));
  } catch {
    throw new Error('Bangumi 返回内容不是 JSON');
  }
}

async function apiGet(pathname, timeoutMs) {
  const res = await net.request(BASE + pathname, {
    method: 'GET',
    timeoutMs: timeoutMs || 12000,
    accept: 'application/json',
    headers: { 'User-Agent': UA }
  });
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  try {
    return JSON.parse(res.body.toString('utf8'));
  } catch {
    throw new Error('Bangumi 返回内容不是 JSON');
  }
}

async function searchAnime(keyword, opts) {
  const q = String(keyword || '').trim();
  if (!q) return [];
  const o = opts || {};
  const limit = Math.min(20, Math.max(1, Number(o.limit) || 15));
  const sort = ['match', 'heat', 'rank', 'score'].includes(o.sort) ? o.sort : 'match';
  try {
    const data = await apiPost(
      '/v0/search/subjects?limit=' + limit + '&offset=0',
      { keyword: q, sort, filter: { type: [2] } },
      o.timeoutMs || 12000
    );
    const list = Array.isArray(data && data.data) ? data.data : [];
    return list.map((it) => normalizeSubject(it)).filter(Boolean);
  } catch (v0Err) {
    // 回退到旧版公开搜索接口
    const data = await apiGet(
      '/search/subject/' + encodeURIComponent(q) + '?type=2&responseGroup=large&max_results=' + limit,
      o.timeoutMs || 12000
    );
    const list = Array.isArray(data && data.list) ? data.list : [];
    return list.map((it) => normalizeSubject(it)).filter(Boolean);
  }
}

function normalizeCalendar(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((day) => {
    const id = Number(day && day.weekday && day.weekday.id) || 0;
    const wd = id >= 1 && id <= 7 ? id % 7 : -1;
    const items = Array.isArray(day && day.items)
      ? day.items.map((it) => normalizeSubject(it, wd >= 0 ? wd : undefined)).filter(Boolean)
      : [];
    return {
      weekday: wd,
      label: String(day && day.weekday && day.weekday.cn || ''),
      items
    };
  }).filter((d) => d.weekday >= 0);
}

async function fetchCalendar(cacheDir, opts) {
  const o = opts || {};
  const cacheFile = cacheDir ? path.join(cacheDir, 'bgm-calendar.json') : '';
  if (!o.force && cacheFile) {
    try {
      const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      if (cached && Array.isArray(cached.days) && Date.now() - (cached.fetchedAt || 0) < CALENDAR_TTL_MS) {
        return { ok: true, days: cached.days, fetchedAt: cached.fetchedAt, fromCache: true };
      }
    } catch {}
  }
  try {
    const raw = await apiGet('/calendar', o.timeoutMs || 12000);
    const days = normalizeCalendar(raw);
    const fetchedAt = Date.now();
    if (cacheFile && days.length) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(cacheFile, JSON.stringify({ fetchedAt, days }), 'utf8');
      } catch {}
    }
    return { ok: true, days, fetchedAt, fromCache: false };
  } catch (err) {
    if (cacheFile) {
      try {
        const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        if (cached && Array.isArray(cached.days) && cached.days.length) {
          return { ok: true, days: cached.days, fetchedAt: cached.fetchedAt || 0, fromCache: true, error: String((err && err.message) || err) };
        }
      } catch {}
    }
    return { ok: false, days: [], fetchedAt: 0, fromCache: false, error: String((err && err.message) || err) };
  }
}

function pickBest(list, keyword) {
  const key = ag.normName(keyword);
  if (!key) return null;
  let best = null, bestScore = 0;
  for (const m of list || []) {
    for (const n of [m.cn, m.native]) {
      const k = ag.normName(n);
      if (!k || k.length < 2) continue;
      let s = 0;
      if (k === key) s = 1000;
      else if (k.includes(key) || key.includes(k)) s = 500 + Math.min(k.length, key.length);
      if (s > bestScore) { bestScore = s; best = m; }
    }
  }
  return bestScore >= 500 ? best : null;
}

async function enrichTitle(keyword) {
  const list = await searchAnime(keyword, { limit: 8, timeoutMs: 10000 });
  const hit = pickBest(list, keyword);
  if (!hit) return { ok: false, error: '没有匹配到条目' };
  return {
    ok: true,
    source: 'bangumi',
    matched: hit.cn || hit.native,
    activedAt: hit.startDate,
    episodes: hit.episodes,
    score: hit.score,
    cover: hit.cover,
    aliases: hit.aliases,
    genres: hit.genres,
    url: hit.url
  };
}

module.exports = {
  searchAnime,
  fetchCalendar,
  enrichTitle,
  normalizeSubject,
  normalizeCalendar,
  pickBest,
  UA
};
