// Anime Garden 开放 API 客户端（https://api.animes.garden）
// 用途：① /subjects 给作品补全/交叉校验开播日与官方译名；
//       ② /resources 直接搜到磁链（聚合了动漫花园 / 蜜柑计划 / 萌番组 / ANi），不需要过验证码。
// 与 yuc.js 一样放在主进程里跑：站点没有 CORS 头，渲染层直连会被拦。
const net = require('./netproxy');

const BASE = 'https://api.animes.garden';

function getJson(url) { return net.fetchJson(url, { timeoutMs: 20000 }); }

const titles=require('../library')
const normName=titles.canonical

// 搜索作品（交叉校验用）：返回 [{id,name,aliases[],activedAt}]
async function searchSubjects(keyword) {
  const url = BASE + '/subjects?page=1&pageSize=30&search=' + encodeURIComponent(keyword);
  const d = await getJson(url);
  const list = Array.isArray(d && d.subjects) ? d.subjects : [];
  return list.map((s) => ({
    id: s.id,
    name: s.name || '',
    aliases: Array.isArray(s.search && s.search.include) ? s.search.include.filter(Boolean) : [],
    activedAt: s.activedAt || ''
  }));
}

const pickSubject=titles.pick

// 补全一条作品资料：返回 {ok, activedAt:'YYYY-MM-DD', matched, aliases[], candidates[]}
async function enrichTitle(keyword) {
  const list = await searchSubjects(keyword);
  const hit = pickSubject(keyword, list);
  if (!hit) return { ok: false, error: '没有匹配到条目', candidates: list.slice(0, 5).map((s) => s.name) };
  return {
    ok: true,
    matched: hit.name,
    activedAt: (hit.activedAt || '').slice(0, 10),
    aliases: hit.aliases || [],
    candidates: list.slice(0, 5).map((s) => s.name)
  };
}

// 搜索资源磁链：返回 [{title, magnet, size, provider, type, createdAt, href}]
async function searchResources(keyword, opts) {
  const o = opts || {};
  const p = new URLSearchParams();
  p.set('search', keyword);
  p.set('page', String(o.page || 1));
  p.set('pageSize', String(o.pageSize || 20));
  if (o.provider) p.set('provider', o.provider);
  const d = await getJson(BASE + '/resources?' + p.toString());
  const list = Array.isArray(d && d.resources) ? d.resources : [];
  return list.map((r) => ({
    title: r.title || '',
    magnet: r.magnet || '',
    size: r.size || 0,
    provider: r.provider || '',
    type: r.type || '',
    createdAt: r.createdAt || '',
    href: r.href || ''
  })).filter((r) => r.magnet);
}

module.exports = { searchSubjects, pickSubject, enrichTitle, searchResources, normName, getJson };
