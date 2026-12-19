// 内嵌资源窗口的 preload：往页面右下角塞一个「抓取磁链 → 追番本」按钮
const { ipcRenderer } = require('electron');

function collectMagnets(limit) {
  const out = [];
  document.querySelectorAll('a[href^="magnet:"],[data-magnet^="magnet:"]').forEach(a => {
    if(out.length>=limit)return
    const row=a.closest('tr,.js-search-results-row')
    const title=row?.querySelector('.magnet-link-wrap,a[href*="/topics/view/"]')?.textContent||a.title||a.textContent||row?.textContent
    out.push({magnet:a.dataset.magnet||a.getAttribute('href'),title:(title||'').trim().slice(0,240)})
  })
  return out;
}

function inject() {
  if (document.getElementById('wb-magnet-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'wb-magnet-bar';
  bar.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;display:flex;gap:8px;align-items:center;font:13px/1.4 system-ui,sans-serif';
  const btn = document.createElement('button');
  btn.textContent = '抓取磁链 → 追番本';
  btn.style.cssText = 'padding:9px 16px;border:0;border-radius:999px;background:#4f46e5;color:#fff;font:inherit;cursor:pointer;box-shadow:0 8px 22px rgba(30,30,60,.3)';
  btn.onclick = event => {
    if(!event.isTrusted)return;
    const list = collectMagnets(100);
    ipcRenderer.send('resource:magnets', { url: location.href, list: list });
    btn.textContent = list.length ? ('已抓取 ' + list.length + ' 条磁链') : '本页没有磁链';
    setTimeout(() => { btn.textContent = '抓取磁链 → 追番本'; }, 1800);
  };
  bar.appendChild(btn);
  (document.body || document.documentElement).appendChild(bar);
}

window.addEventListener('DOMContentLoaded', () => { try { inject(); } catch (e) { /* 忽略 */ } });
window.addEventListener('load', () => { try { inject(); } catch (e) { /* 忽略 */ } });
