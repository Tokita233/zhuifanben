// 代理感知的抓取工具
// 背景：不少开发机/公司网络只允许通过 HTTP 代理出网（curl 会自动读 http_proxy，
//       Node/Electron 默认不会），于是同样的地址 curl 能通、程序却超时。
// 这里统一处理：http 走「绝对地址 + 代理」，https 走 CONNECT 隧道后再 TLS。
const http = require('http');
const https = require('https');
const tls = require('tls');
const { URL } = require('url');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function envProxy(protocol) {
  const e = process.env;
  const v = protocol === 'https:'
    ? (e.HTTPS_PROXY || e.https_proxy || e.HTTP_PROXY || e.http_proxy)
    : (e.HTTP_PROXY || e.http_proxy);
  return v && /^https?:\/\//i.test(v) ? v : '';
}

// 给 Electron 的 session.setProxy 用：返回 'http://host:port' 或 ''
function proxyRules() {
  const p = envProxy('https:') || envProxy('http:');
  if (!p) return '';
  try { const u = new URL(p); return u.protocol + '//' + u.host; } catch (e) { return ''; }
}

function rawRequest(opts, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = http.request(opts, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size > 12 * 1024 * 1024) { req.destroy(); return reject(new Error('响应体过大')); }
        chunks.push(c);
      });
      res.on('end', () => resolve({ status: res.statusCode || 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

// https over 代理：先 CONNECT 建隧道，再在隧道上做 TLS
function httpsViaProxy(proxyUrl, target, timeoutMs, opts) {
  return new Promise((resolve, reject) => {
    const p = new URL(proxyUrl);
    const port = target.port || 443;
    const connectReq = http.request({
      host: p.hostname,
      port: p.port || 80,
      method: 'CONNECT',
      path: target.hostname + ':' + port,
      headers: { Host: target.hostname + ':' + port, 'User-Agent': UA }
    });
    let settled = false;
    const fail = (e) => { if (!settled) { settled = true; reject(e); } };
    connectReq.setTimeout(timeoutMs, () => connectReq.destroy(new Error('代理连接超时')));
    connectReq.on('error', fail);
    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); return fail(new Error('代理 CONNECT 失败 HTTP ' + res.statusCode)); }
      const tlsSock = tls.connect({ socket: socket, servername: target.hostname, rejectUnauthorized: false }, () => {
        const body = opts && opts.body;
        const head = [
          (opts && opts.method ? opts.method : 'GET') + ' ' + target.pathname + target.search + ' HTTP/1.1',
          'Host: ' + target.hostname,
          'User-Agent: ' + UA,
          'Accept: ' + ((opts && opts.accept) || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8'),
          'Accept-Language: zh-CN,zh;q=0.9',
          'Connection: close'
        ];
        if (body) head.push('Content-Type: application/json', 'Content-Length: ' + Buffer.byteLength(body));
        Object.keys((opts && opts.headers) || {}).forEach((k) => head.push(k + ': ' + opts.headers[k]));
        tlsSock.write(head.join('\r\n') + '\r\n\r\n');
        if (body) tlsSock.write(body);
      });
      const chunks = [];
      let size = 0;
      tlsSock.setTimeout(timeoutMs, () => tlsSock.destroy(new Error('请求超时')));
      tlsSock.on('data', (c) => {
        size += c.length;
        if (size > 12 * 1024 * 1024) { tlsSock.destroy(); return fail(new Error('响应体过大')); }
        chunks.push(c);
      });
      tlsSock.on('error', fail);
      tlsSock.on('end', () => {
        if (settled) return;
        settled = true;
        const buf = Buffer.concat(chunks);
        const sep = buf.indexOf('\r\n\r\n');
        if (sep < 0) return reject(new Error('响应格式异常'));
        const headText = buf.slice(0, sep).toString('latin1');
        const status = +(/^HTTP\/\d\.\d\s+(\d+)/.exec(headText) || [])[1] || 0;
        const headers = {};
        for (const line of headText.split('\r\n').slice(1)) {
          const ci = line.indexOf(':');
          if (ci > 0) headers[line.slice(0, ci).trim().toLowerCase()] = line.slice(ci + 1).trim();
        }
        let payload = buf.slice(sep + 4);
        if (/chunked/i.test(headers['transfer-encoding'] || '')) payload = dechunk(payload);
        resolve({ status: status, headers: headers, body: payload });
      });
    });
    connectReq.end();
  });
}

function dechunk(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf('\r\n', i);
    if (nl < 0) break;
    const len = parseInt(buf.slice(i, nl).toString('latin1'), 16);
    if (!len || isNaN(len)) break;
    out.push(buf.slice(nl + 2, nl + 2 + len));
    i = nl + 2 + len + 2;
  }
  return Buffer.concat(out);
}

// 单次尝试（指定是否走代理）
async function attempt(url, o, proxy) {
  const timeout = o.timeoutMs || 15000;
  const u = new URL(url);
  if (proxy) {
    if (u.protocol === 'https:') return httpsViaProxy(proxy, u, timeout, o);
    const p = new URL(proxy);
    return rawRequest({
      host: p.hostname, port: p.port || 80, method: o.method || 'GET',
      path: url, headers: { Host: u.hostname, 'User-Agent': UA, 'Connection': 'close' }
    }, o.body, timeout);
  }
  if (u.protocol === 'https:') {
    return new Promise((resolve, reject) => {
      const req = https.request({
        hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method: o.method || 'GET',
        headers: Object.assign({
          'User-Agent': UA,
          'Accept': o.accept || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9',
          'Connection': 'close'
        }, o.headers || {}),
        rejectUnauthorized: false
      }, (r) => {
        const chunks = []; let size = 0;
        r.on('data', (c) => { size += c.length; if (size > 12 * 1024 * 1024) { req.destroy(); return reject(new Error('响应体过大')); } chunks.push(c); });
        r.on('end', () => resolve({ status: r.statusCode || 0, headers: r.headers, body: Buffer.concat(chunks) }));
      });
      req.setTimeout(timeout, () => req.destroy(new Error('请求超时')));
      req.on('error', reject);
      if (o.body) req.write(o.body);
      req.end();
    });
  }
  return rawRequest({
    hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search, method: o.method || 'GET',
    headers: Object.assign({ 'User-Agent': UA, 'Accept': o.accept || 'text/html,*/*;q=0.8', 'Connection': 'close' }, o.headers || {})
  }, o.body, timeout);
}

// 统一入口：配了代理就先走代理，代理不通再自动回退直连（反之亦然）
async function request(url, opts) {
  const o = opts || {};
  const u = new URL(url);
  const proxy = o.noProxy ? '' : envProxy(u.protocol);
  const order = proxy ? [proxy, ''] : [''];
  let lastErr = null;
  for (let i = 0; i < order.length; i++) {
    try { return await attempt(url, o, order[i]); }
    catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('请求失败');
}

async function fetchText(url, opts) {
  const o = opts || {};
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const res = await request(current, o);
    if ([301, 302, 303, 307, 308].indexOf(res.status) >= 0 && res.headers && res.headers.location) {
      current = new URL(res.headers.location, current).toString();
      o.body = null;
      continue;
    }
    if (res.status !== 200) throw new Error('HTTP ' + res.status);
    return res.body.toString('utf8');
  }
  throw new Error('重定向次数过多');
}

async function fetchJson(url, opts) {
  const res = await request(url, opts);
  if (res.status !== 200) throw new Error('HTTP ' + res.status);
  try { return JSON.parse(res.body.toString('utf8')); } catch (e) { throw new Error('返回内容不是 JSON'); }
}

module.exports = { request, fetchText, fetchJson, proxyRules, envProxy, UA };
