// yuc.wiki 季番表抓取模块
// 独立成模块，便于主进程调用，也便于用纯 Node 直接做联网自检。
//
// 背景：yuc.wiki 只提供 http（不支持 https），且没有 CORS 头，
// 浏览器里直接抓会被跨域拦下，所以统一由主进程代理请求，渲染层只负责解析 HTML。
// 抓到的原始 HTML 会落到 userData/season-cache/，断网时自动回退到缓存。
const fs = require('fs');
const net = require('./netproxy');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const MAX_BYTES = 12 * 1024 * 1024;

// 2026-10-10 → '202610'
function quarterOf(date) {
  const d = date || new Date();
  const qm = [1, 4, 7, 10][Math.floor(d.getMonth() / 3)];
  return String(d.getFullYear()) + String(qm).padStart(2, '0');
}

// 抓取页面文本（自动走系统/环境代理，带重定向与超时）
function fetchText(url, redirects) {
  return net.fetchText(url, { timeoutMs: 20000 });
}

function cachePaths(cacheDir, q) {
  if (!cacheDir) return null;
  return { html: path.join(cacheDir, q + '.html'), meta: path.join(cacheDir, q + '.json') };
}

// 返回 { ok, quarter, url, html, fetchedAt, fromCache, error }
// ok=false 仅当联网失败且本地也没有缓存。
async function fetchSeason(quarter, cacheDir) {
  let q = String(quarter || '').trim();
  if (!/^\d{6}$/.test(q)) q = quarterOf(new Date());
  const url = 'http://yuc.wiki/' + q + '/';
  const cp = cachePaths(cacheDir, q);
  try {
    const html = await fetchText(url);
    if (cp) {
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(cp.html, html, 'utf8');
        fs.writeFileSync(cp.meta, JSON.stringify({ quarter: q, url, fetchedAt: Date.now(), size: html.length }), 'utf8');
      } catch (e) { /* 缓存失败不影响本次返回 */ }
    }
    return { ok: true, quarter: q, url, html, fetchedAt: Date.now(), fromCache: false, error: '' };
  } catch (err) {
    const msg = String((err && err.message) || err);
    // 网络失败时回退到离线缓存，保证依然能看新番表
    if (cp) {
      try {
        if (fs.existsSync(cp.html)) {
          const html = fs.readFileSync(cp.html, 'utf8');
          let meta = {};
          try { meta = JSON.parse(fs.readFileSync(cp.meta, 'utf8')); } catch (e2) { /* 忽略 */ }
          return { ok: true, quarter: q, url, html, fetchedAt: meta.fetchedAt || 0, fromCache: true, error: msg };
        }
      } catch (e2) { /* 忽略 */ }
    }
    return { ok: false, quarter: q, url, html: '', fetchedAt: 0, fromCache: false, error: msg };
  }
}

module.exports = { quarterOf, fetchText, fetchSeason, UA };
