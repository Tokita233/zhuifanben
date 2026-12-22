// 蜜柑计划（Mikan Project）资源解析
// 站点：https://mikanime.tv  （旧域名 mikanani.me 部分网络下已连不上，作为备用一起试）
// 特点：搜索页服务端就带着磁链（<input class="js-episode-select" data-magnet="...">），
//       不像 kisssub 需要过人机验证，所以可以像 Anime Garden 一样直接搜。
const net = require('./netproxy');

const SITES = ['https://mikanime.tv', 'https://mikanani.me'];

// 抓页面（自动走系统/环境代理）
function getText(url, timeoutMs) {
  return net.fetchText(url, { timeoutMs: timeoutMs || 15000 });
}

// HTML 实体解码（标题里大量 &#x...; 与 &amp;）
function decodeEntities(s) {
  return String(s || '')
    .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}
function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(); }

// 从一个搜索结果页里抽 [{title,magnet,href}]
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

// 搜索资源：依次尝试可用站点，返回 {ok,list,site,error}
async function searchResource(keyword, opts) {
  const o = opts || {};
  const sites = o.site ? [o.site] : SITES;
  let lastErr = '';
  for (let i = 0; i < sites.length; i++) {
    const base = sites[i];
    const url = base + '/Home/Search?searchstr=' + encodeURIComponent(keyword);
    try {
      const html = await getText(url, o.timeoutMs || 15000);
      const list = parseSearchPage(html, base);
      if (list.length) return { ok: true, site: base, list: o.pageSize ? list.slice(0, o.pageSize) : list, error: '' };
      lastErr = '没有搜到结果';
    } catch (e) {
      lastErr = String((e && e.message) || e);
    }
  }
  return { ok: false, site: '', list: [], error: lastErr || '全部站点都不可用' };
}

// 连通性检查：用于「源可用性」面板
async function check() {
  const out = [];
  for (let i = 0; i < SITES.length; i++) {
    const base = SITES[i];
    const t0 = Date.now();
    try {
      await getText(base + '/Home/Search?searchstr=' + encodeURIComponent('test'), 8000);
      out.push({ name: base, ok: true, ms: Date.now() - t0 });
    } catch (e) {
      out.push({ name: base, ok: false, ms: Date.now() - t0, error: String((e && e.message) || e) });
    }
  }
  return out;
}

module.exports = { searchResource, check, parseSearchPage, decodeEntities, SITES };
