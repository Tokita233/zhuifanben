// 蜜柑计划（Mikan Project）资源解析
// 优先调用 2026-12 公开的 Public API v1（结构化 JSON：含文件大小、UTC 发布时间、bangumiId、subtitleGroupId 与分页），
// 若当前镜像不支持或接口异常，自动回退到 /Home/Search HTML 解析。
const net = require('./netproxy');

const SITES = ['https://mikanime.tv', 'https://mikanani.kas.pub', 'https://mikanani.me'];

// 抓页面/接口（自动走系统/环境代理）
function getText(url, timeoutMs) {
  return net.fetchText(url, { timeoutMs: timeoutMs || 15000 });
}

// HTML 实体解码（Titles/旧版 HTML 回退用）
function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }

// "288.1 MB" / "1.30 GB" -> 字节数（兼容渲染层 fmtSize）
function parseSizeBytes(s) {
  const m = String(s || '').trim().match(/^(\d+(?:\.\d+)?)\s*(B|KB|KiB|MB|MiB|GB|GiB|TB|TiB)$/i);
  if (!m) return 0;
  const unit = m[2].toUpperCase();
  const pow = unit[0] === 'T' ? 4 : unit[0] === 'G' ? 3 : unit[0] === 'M' ? 2 : unit[0] === 'K' ? 1 : 0;
  return Math.round(Number(m[1]) * Math.pow(1024, pow));
}

// Mikan v1 API 返回的 publishedAt 不带时区后缀，实测为 UTC 时间（补 Z 避免本地时区少算 8 小时）。
function parseUtcTime(s) {
  const raw = String(s || '').trim();
  if (!raw) return 0;
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : raw + 'Z';
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

// 从一个旧版 HTML 搜索结果页里抽 [{title,magnet,href}]
function parseSearchPage(html, base) {
  const out = [];
  const seen = {};
  // 蜜柑在浏览器内分页，后续页的隐藏行也在同一份 HTML 中。
  const rows = String(html || '').split('js-search-results-row');
  rows.forEach((chunk) => {
    const m = /data-magnet="([^"]+)"/.exec(chunk);
    if (!m) return;
    const magnet = decodeEntities(m[1]);
    if (!/^magnet:/i.test(magnet)) return;
    const t = /class="magnet-link-wrap"[^>]*>([\s\S]*?)<\/a>/.exec(chunk);
    const title = t ? stripTags(decodeEntities(t[1])) : '';
    const h = /href="(\/Home\/Episode\/[^"]+)"/.exec(chunk);
    if (seen[magnet]) return;
    seen[magnet] = 1;
    out.push({ title: title || '(未命名)', magnet: magnet, href: h ? base + h[1] : base });
  });
  return out;
}

function normalizeEpisode(item, base) {
  const hash = String(item?.hash || '').toLowerCase();
  const validHash = /^[a-f0-9]{40}$/.test(hash) ? hash : '';
  const time = parseUtcTime(item?.publishedAt);
  return {
    title: String(item?.title || '(未命名)').trim(),
    magnet: String(item?.magnetUrl || '').trim(),
    href: validHash ? base + '/Home/Episode/' + validHash : base,
    hash: validHash,
    size: parseSizeBytes(item?.size),
    time,
    createdAt: time ? new Date(time).toISOString() : '',
    bangumiId: Number.isInteger(item?.bangumiId) && item.bangumiId > 0 ? item.bangumiId : 0,
    bangumiTitle: String(item?.bangumiTitle || '').trim(),
    subtitleGroupId: Number.isInteger(item?.subtitleGroupId) && item.subtitleGroupId > 0 ? item.subtitleGroupId : 0,
    subtitleGroupName: String(item?.subtitleGroupName || '').trim()
  };
}

// 解析 /api/v1/search 或 /api/v1/bangumi/{id}/episodes JSON 响应
function parseSearchApi(data, base) {
  if (!data || !Array.isArray(data.items)) throw new Error('API 返回格式无效');
  const out = [];
  const seen = new Set();
  for (const raw of data.items) {
    const item = normalizeEpisode(raw, base);
    if (!/^magnet:/i.test(item.magnet)) continue;
    const key = item.hash || item.magnet;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return {
    list: out,
    page: Number(data.page) || 1,
    pageSize: Number(data.pageSize) || out.length,
    total: Number(data.total) || out.length,
    hasMore: !!data.hasMore
  };
}

async function getJson(url, timeoutMs) {
  return JSON.parse(await getText(url, timeoutMs));
}

async function searchApi(base, keyword, opts) {
  const page = Math.max(1, Number(opts.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(opts.pageSize) || 60));
  const qs = new URLSearchParams({ q: keyword, page: String(page), pageSize: String(pageSize) });
  if (Number.isInteger(opts.subtitleGroupId) && opts.subtitleGroupId > 0) {
    qs.set('subtitleGroupId', String(opts.subtitleGroupId));
  }
  const data = await getJson(base + '/api/v1/search?' + qs.toString(), opts.timeoutMs || 15000);
  return parseSearchApi(data, base);
}

async function bangumiDetail(id, opts) {
  if (!Number.isInteger(id) || id <= 0) throw new Error('无效的番组 ID');
  const o = opts || {};
  const sites = o.site ? [o.site] : SITES;
  let lastErr = '';
  for (const base of sites) {
    try {
      return await getJson(base + '/api/v1/bangumi/' + id, o.timeoutMs || 8000);
    } catch (e) { lastErr = String((e && e.message) || e); }
  }
  throw new Error(lastErr || '无法读取蜜柑番组详情');
}

async function bangumiEpisodes(id, opts) {
  if (!Number.isInteger(id) || id <= 0) throw new Error('无效的番组 ID');
  const o = opts || {};
  const page = Math.max(1, Number(o.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(o.pageSize) || 100));
  const qs = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (Number.isInteger(o.subtitleGroupId) && o.subtitleGroupId > 0) {
    qs.set('subtitleGroupId', String(o.subtitleGroupId));
  }
  const sites = o.site ? [o.site] : SITES;
  let lastErr = '';
  for (const base of sites) {
    try {
      const data = await getJson(base + '/api/v1/bangumi/' + id + '/episodes?' + qs.toString(), o.timeoutMs || 8000);
      return { site: base, ...parseSearchApi(data, base) };
    } catch (e) { lastErr = String((e && e.message) || e); }
  }
  throw new Error(lastErr || '无法读取蜜柑番组资源');
}

// 搜索资源：优先走 Public API v1，失败再回退旧版 HTML 搜索页。
async function searchResource(keyword, opts) {
  const o = opts || {};
  const sites = o.site ? [o.site] : SITES;
  let lastErr = '';
  for (let i = 0; i < sites.length; i++) {
    const base = sites[i];
    if (o.api !== false) {
      try {
        const res = await searchApi(base, keyword, o);
        if (res.list.length) {
          return { ok: true, site: base, api: true, list: res.list, page: res.page, total: res.total, hasMore: res.hasMore, error: '' };
        }
        return { ok: false, site: base, api: true, list: [], page: res.page, total: 0, hasMore: false, error: '没有搜到结果' };
      } catch (e) {
        lastErr = String((e && e.message) || e);
      }
    }
    if (Number(o.page) > 1) continue;
    const url = base + '/Home/Search?searchstr=' + encodeURIComponent(keyword);
    try {
      const html = await getText(url, o.timeoutMs || 15000);
      const list = parseSearchPage(html, base);
      if (list.length) {
        const sliced = o.pageSize ? list.slice(0, o.pageSize) : list;
        return { ok: true, site: base, api: false, list: sliced, page: 1, total: list.length, hasMore: false, error: '' };
      }
      lastErr = '没有搜到结果';
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
  }
  return { ok: false, site: '', api: false, list: [], page: Number(o.page) || 1, total: 0, hasMore: false, error: lastErr || '全部站点都不可用' };
}

// 连通性检查：用于「源可用性」面板
async function check() {
  const out = [];
  for (let i = 0; i < SITES.length; i++) {
    const base = SITES[i];
    const t0 = Date.now();
    try {
      const r = await searchResource('test', { site: base, pageSize: 1, timeoutMs: 8000 });
      if (!r.ok && r.error !== '没有搜到结果') throw new Error(r.error);
      out.push({ name: base, ok: true, ms: Date.now() - t0, api: !!r.api });
    } catch (e) {
      out.push({ name: base, ok: false, ms: Date.now() - t0, error: String((e && e.message) || e) });
    }
  }
  return out;
}

module.exports = {
  searchResource, check, parseSearchPage, parseSearchApi,
  parseSizeBytes, parseUtcTime, bangumiDetail, bangumiEpisodes,
  decodeEntities, SITES
};
