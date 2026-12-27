// 代理感知的抓取工具
// 支持 Windows 系统代理自动检测（HKCU Internet Settings + 15s TTL 缓存）、
// 环境变量代理（HTTP_PROXY / HTTPS_PROXY / ALL_PROXY）以及 HTTP 与 SOCKS5 代理协议。
// http 走「绝对地址 + HTTP 代理」或 SOCKS5 隧道；https 走 HTTP CONNECT / SOCKS5 隧道后再由 Node https.request 做 TLS。
const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { URL } = require('url');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const MAX_BYTES = 12 * 1024 * 1024;
const PROXY_CACHE_TTL_MS = 15000;
const REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';

let regCache = { at: 0, data: null };

function clearProxyCache() {
  regCache = { at: 0, data: null };
}

function tlsRejectUnauthorized(opts) {
  if (opts && typeof opts.rejectUnauthorized === 'boolean') return opts.rejectUnauthorized;
  return process.env.ZFB_INSECURE_TLS === '1' ? false : true;
}

function normalizeProtocol(protocol) {
  return protocol === 'http:' || protocol === 'http' ? 'http:' : 'https:';
}

function formatHostForUrl(host) {
  return net.isIP(host) === 6 ? '[' + host + ']' : host;
}

function isValidHost(host) {
  if (!host || typeof host !== 'string') return false;
  if (/[\s/\\?#"'<>@;]/.test(host)) return false;
  if (net.isIP(host)) return true;
  return /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(host) && !host.includes('..');
}

function parseSingleProxy(raw, defaultType) {
  const s = String(raw || '').trim();
  if (!s || /[\r\n]/.test(s)) return null;

  const schemeMatch = /^([a-z][a-z0-9+.-]*):\/\//i.exec(s);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    let type;
    let normScheme;
    if (scheme === 'http' || scheme === 'https') {
      type = 'HTTP';
      normScheme = scheme;
    } else if (scheme === 'socks' || scheme === 'socks5' || scheme === 'socks5h') {
      type = 'SOCKS5';
      normScheme = 'socks5';
    } else {
      return null;
    }

    let u;
    try {
      u = new URL(s);
    } catch (e) {
      return null;
    }
    const host = (u.hostname || '').replace(/^\[|\]$/g, '');
    if (!isValidHost(host)) return null;

    let port;
    if (u.port) {
      port = Number(u.port);
    } else if (scheme === 'http') {
      port = 80;
    } else if (scheme === 'https') {
      port = 443;
    } else {
      return null;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

    const result = {
      type,
      host,
      port,
      url: normScheme + '://' + formatHostForUrl(host) + ':' + port
    };
    if (u.username || u.password) {
      result.auth = {
        username: decodeURIComponent(u.username || ''),
        password: decodeURIComponent(u.password || '')
      };
    }
    return result;
  }

  // Plain host:port or [ipv6]:port
  const stripped = s.replace(/\/+$/, '');
  let host = '';
  let portStr = '';
  if (stripped.startsWith('[')) {
    const m = /^\[([^\]]+)\]:(\d+)$/.exec(stripped);
    if (!m) return null;
    host = m[1];
    portStr = m[2];
    if (net.isIP(host) !== 6) return null;
  } else {
    const idx = stripped.lastIndexOf(':');
    if (idx <= 0) return null;
    host = stripped.slice(0, idx);
    portStr = stripped.slice(idx + 1);
    if (!/^\d+$/.test(portStr)) return null;
    if (!isValidHost(host)) return null;
  }

  const port = Number(portStr);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  const type = defaultType === 'SOCKS5' ? 'SOCKS5' : 'HTTP';
  const normScheme = type === 'SOCKS5' ? 'socks5' : 'http';
  return {
    type,
    host,
    port,
    url: normScheme + '://' + formatHostForUrl(host) + ':' + port
  };
}

// 解析代理配置字符串：支持 host:port、http://...、https://...、socks5://...、
// 以及 Windows ProxyServer 多协议格式（http=...;https=...;socks=...）
function parseProxyString(raw, protocol) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  const proto = normalizeProtocol(protocol);

  // Windows multi-protocol syntax: e.g. "http=127.0.0.1:7890;https=127.0.0.1:7891;socks=127.0.0.1:1080"
  if (s.includes('=') && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    const map = {};
    for (const part of s.split(';')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim().toLowerCase();
      const v = trimmed.slice(eq + 1).trim();
      if (k && v) map[k] = v;
    }
    const order = proto === 'https:'
      ? [['https', 'HTTP'], ['http', 'HTTP'], ['socks5', 'SOCKS5'], ['socks5h', 'SOCKS5'], ['socks', 'SOCKS5']]
      : [['http', 'HTTP'], ['socks5', 'SOCKS5'], ['socks5h', 'SOCKS5'], ['socks', 'SOCKS5']];
    for (const [key, defType] of order) {
      if (map[key]) {
        const parsed = parseSingleProxy(map[key], defType);
        if (parsed) return parsed;
      }
    }
    return null;
  }

  return parseSingleProxy(s, 'HTTP');
}

function parseRegistryOutput(output) {
  const text = String(output || '');
  const enMatch = /^\s*ProxyEnable\s+REG_DWORD\s+0x([0-9a-f]+)\b/im.exec(text);
  const enabled = !!(enMatch && parseInt(enMatch[1], 16) !== 0);
  const srvMatch = /^\s*ProxyServer\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)$/im.exec(text);
  const ovrMatch = /^\s*ProxyOverride\s+REG_(?:SZ|EXPAND_SZ)\s+(.+)$/im.exec(text);
  return {
    enabled,
    server: srvMatch ? srvMatch[1].trim() : '',
    override: ovrMatch ? ovrMatch[1].trim() : ''
  };
}

function readWindowsProxy(force) {
  if (process.platform !== 'win32') return null;
  const now = Date.now();
  if (!force && regCache.at && (now - regCache.at) < PROXY_CACHE_TTL_MS) {
    return regCache.data;
  }
  try {
    const out = execFileSync('reg', ['query', REG_KEY], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 1500
    });
    regCache = { at: now, data: parseRegistryOutput(out) };
  } catch (e) {
    regCache = { at: now, data: { enabled: false, server: '', override: '' } };
  }
  return regCache.data;
}

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || h === '127.0.0.1' || h.startsWith('127.');
}

function escapeRegex(s) {
  return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function shouldBypassProxy(hostname, overrideList, isEnvNoProxy) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return false;
  const raw = String(overrideList || '').trim();
  const tokens = raw ? raw.split(/[;,\s]+/).map((t) => t.trim().toLowerCase()).filter(Boolean) : [];

  // Windows WinINET bypasses loopback by default unless "<-loopback>" is explicitly listed
  if (!isEnvNoProxy && isLoopbackHost(h) && !tokens.includes('<-loopback>')) {
    return true;
  }

  for (let rule of tokens) {
    if (!rule || rule === '<-loopback>') continue;
    if (rule === '*') return true;
    if (rule === '<local>') {
      if (!h.includes('.') || isLoopbackHost(h)) return true;
      continue;
    }
    rule = rule.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    if (rule.startsWith('[')) {
      rule = rule.replace(/^\[([^\]]+)\](?::\d+)?$/, '$1');
    } else if (!rule.includes('::')) {
      rule = rule.replace(/:\d+$/, '');
    }
    if (!rule) continue;
    if (rule.includes('*')) {
      const re = new RegExp('^' + escapeRegex(rule).replace(/\\\*/g, '.*') + '$', 'i');
      if (re.test(h)) return true;
    } else if (rule.startsWith('.')) {
      if (h === rule.slice(1) || h.endsWith(rule)) return true;
    } else if (h === rule || (isEnvNoProxy && h.endsWith('.' + rule))) {
      return true;
    }
  }
  return false;
}

function safeHostname(urlStr) {
  try { return new URL(urlStr).hostname; } catch (e) { return ''; }
}

function envProxyInfo(protocol, env) {
  const e = env || process.env;
  const proto = normalizeProtocol(protocol);
  const candidates = proto === 'https:'
    ? [e.HTTPS_PROXY, e.https_proxy, e.HTTP_PROXY, e.http_proxy, e.ALL_PROXY, e.all_proxy]
    : [e.HTTP_PROXY, e.http_proxy, e.ALL_PROXY, e.all_proxy];
  for (const v of candidates) {
    if (!v || !String(v).trim()) continue;
    const parsed = parseProxyString(String(v).trim(), proto);
    if (parsed) return parsed;
  }
  return null;
}

function envProxy(protocol) {
  const p = envProxyInfo(protocol);
  return p ? p.url : '';
}

// 检测 Windows 系统代理（含 15s 缓存）或环境变量代理
function detectSystemProxy(opts) {
  const o = opts || {};
  const proto = normalizeProtocol(o.protocol);
  const targetHost = o.hostname || (o.url ? safeHostname(o.url) : '');

  if (process.platform === 'win32' && !o.skipRegistry) {
    const reg = readWindowsProxy(!!o.force);
    if (reg && reg.enabled && reg.server) {
      if (!targetHost || !shouldBypassProxy(targetHost, reg.override, false)) {
        const parsed = parseProxyString(reg.server, proto);
        if (parsed) return { ...parsed, source: 'system' };
      }
    }
  }

  const env = o.env || process.env;
  const noProxy = env.NO_PROXY || env.no_proxy || '';
  if (!targetHost || !shouldBypassProxy(targetHost, noProxy, true)) {
    const parsed = envProxyInfo(proto, env);
    if (parsed) return { ...parsed, source: 'env' };
  }

  return null;
}

// 给 Electron 的 session.setProxy 和连通性面板用：返回 'http://host:port' / 'socks5://host:port' 或 ''
function proxyRules() {
  const ep = envProxyInfo('https:') || envProxyInfo('http:');
  if (ep) return ep.url;
  const sp = detectSystemProxy({ protocol: 'https:' }) || detectSystemProxy({ protocol: 'http:' });
  return sp ? sp.url : '';
}

function resolveActiveProxy(urlObj, opts) {
  const o = opts || {};
  if (o.noProxy) return null;
  if (o.proxy) {
    return typeof o.proxy === 'string' ? parseProxyString(o.proxy, urlObj.protocol) : o.proxy;
  }
  const env = process.env;
  const noProxy = env.NO_PROXY || env.no_proxy || '';
  if (noProxy && shouldBypassProxy(urlObj.hostname, noProxy, true)) return null;
  const ep = envProxyInfo(urlObj.protocol, env);
  if (ep) return { ...ep, source: 'env' };
  return detectSystemProxy({ protocol: urlObj.protocol, hostname: urlObj.hostname });
}

function buildHeaders(o, target, extra) {
  const headers = {
    'User-Agent': UA,
    'Accept': (o && o.accept) || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Accept-Encoding': 'gzip, deflate',
    'Connection': 'close'
  };
  const setCI = (key, val) => {
    const low = key.toLowerCase();
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === low) delete headers[k];
    }
    headers[key] = val;
  };
  const hasCI = (key) => {
    const low = key.toLowerCase();
    return Object.keys(headers).some((k) => k.toLowerCase() === low);
  };
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== null) setCI(k, v);
    }
  }
  if (o && o.headers) {
    for (const [k, v] of Object.entries(o.headers)) {
      if (v !== undefined && v !== null) setCI(k, v);
    }
  }
  if (o && o.body !== undefined && o.body !== null && o.body !== '') {
    if (!hasCI('Content-Type')) setCI('Content-Type', 'application/json');
    if (!hasCI('Content-Length')) setCI('Content-Length', String(Buffer.byteLength(o.body)));
  }
  return headers;
}

function decompressBody(buf, encoding) {
  if (!buf || !buf.length || !encoding) return Promise.resolve(buf);
  const enc = String(encoding).trim().toLowerCase().split(',')[0].trim();
  const opts = { maxOutputLength: MAX_BYTES };
  const mapErr = (e) => (e && e.code === 'ERR_BUFFER_TOO_LARGE' ? new Error('响应体过大') : e);
  if (enc === 'gzip' || enc === 'x-gzip') {
    return new Promise((resolve, reject) => {
      zlib.gunzip(buf, opts, (err, out) => (err ? reject(mapErr(err)) : resolve(out)));
    });
  }
  if (enc === 'deflate') {
    return new Promise((resolve, reject) => {
      zlib.inflate(buf, opts, (err, out) => {
        if (!err) return resolve(out);
        if (err.code === 'ERR_BUFFER_TOO_LARGE') return reject(new Error('响应体过大'));
        zlib.inflateRaw(buf, opts, (err2, out2) => (err2 ? reject(mapErr(err2)) : resolve(out2)));
      });
    });
  }
  if (enc === 'br' && typeof zlib.brotliDecompress === 'function') {
    return new Promise((resolve, reject) => {
      zlib.brotliDecompress(buf, opts, (err, out) => (err ? reject(mapErr(err)) : resolve(out)));
    });
  }
  return Promise.resolve(buf);
}

function executeRequest(mod, reqOpts, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let ended = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const req = mod.request(reqOpts, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          req.destroy();
          return fail(new Error('响应体过大'));
        }
        chunks.push(chunk);
      });
      res.on('error', fail);
      res.on('aborted', () => { if (!ended) fail(new Error('连接意外中断')); });
      res.on('end', () => {
        ended = true;
        if (settled) return;
        const raw = Buffer.concat(chunks);
        decompressBody(raw, res.headers && res.headers['content-encoding'])
          .then((decoded) => {
            if (settled) return;
            settled = true;
            resolve({ status: res.statusCode || 0, headers: res.headers || {}, body: decoded });
          })
          .catch(fail);
      });
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error('请求超时')));
    req.on('error', fail);
    if (body !== undefined && body !== null && body !== '') {
      req.write(body);
    }
    req.end();
  });
}

function ipv6ToBytes(ip) {
  let addr = String(ip || '').replace(/^\[|\]$/g, '').split('%')[0];
  const lastColon = addr.lastIndexOf(':');
  if (lastColon >= 0 && addr.slice(lastColon + 1).includes('.')) {
    const v4 = addr.slice(lastColon + 1).split('.').map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      throw new Error('无效的 IPv6 地址');
    }
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    addr = addr.slice(0, lastColon + 1) + hi + ':' + lo;
  }
  const halves = addr.split('::');
  if (halves.length > 2) throw new Error('无效的 IPv6 地址');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 0)) {
    throw new Error('无效的 IPv6 地址');
  }
  const parts = halves.length === 2
    ? [...left, ...Array(missing).fill('0'), ...right]
    : left;
  const buf = Buffer.alloc(16);
  for (let i = 0; i < 8; i++) {
    const v = parseInt(parts[i], 16);
    if (!Number.isFinite(v) || v < 0 || v > 0xffff) throw new Error('无效的 IPv6 地址');
    buf.writeUInt16BE(v, i * 2);
  }
  return buf;
}

// 零依赖 SOCKS5 客户端握手（支持域名 ATYP 0x03、IPv4 0x01、IPv6 0x04 及可选账密认证）
function socks5Connect(proxy, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: proxy.host, port: proxy.port });
    let settled = false;
    let buf = Buffer.alloc(0);
    let waiter = null;

    const cleanup = () => {
      waiter = null;
      sock.removeListener('data', onData);
      sock.removeListener('error', onError);
      sock.removeListener('close', onClose);
      sock.removeListener('timeout', onTimeout);
      sock.setTimeout(0);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      sock.destroy();
      reject(err);
    };
    const onError = (err) => fail(new Error('SOCKS5 代理连接失败: ' + ((err && err.message) || err)));
    const onClose = () => fail(new Error('SOCKS5 代理连接意外关闭'));
    const onTimeout = () => fail(new Error('代理连接超时'));
    const onData = (chunk) => {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      if (waiter && buf.length >= waiter.n) {
        const w = waiter;
        waiter = null;
        const slice = Buffer.from(buf.subarray(0, w.n));
        buf = buf.subarray(w.n);
        w.resolve(slice);
      }
    };
    const readBytes = (n) => {
      if (buf.length >= n) {
        const slice = Buffer.from(buf.subarray(0, n));
        buf = buf.subarray(n);
        return Promise.resolve(slice);
      }
      return new Promise((res) => { waiter = { n, resolve: res }; });
    };

    sock.setTimeout(timeoutMs);
    sock.on('data', onData);
    sock.on('error', onError);
    sock.on('close', onClose);
    sock.on('timeout', onTimeout);

    sock.once('connect', async () => {
      try {
        const hasAuth = !!(proxy.auth && (proxy.auth.username || proxy.auth.password));
        sock.write(hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]));
        const methodReply = await readBytes(2);
        if (methodReply[0] !== 0x05) throw new Error('SOCKS5 代理协议版本无效');
        const method = methodReply[1];
        if (method === 0xff) throw new Error('SOCKS5 代理拒绝认证方式');
        if (method === 0x02) {
          if (!hasAuth) throw new Error('SOCKS5 代理需要用户名和密码认证');
          const uBuf = Buffer.from(proxy.auth.username || '', 'utf8');
          const pBuf = Buffer.from(proxy.auth.password || '', 'utf8');
          if (uBuf.length > 255 || pBuf.length > 255) throw new Error('SOCKS5 代理认证信息过长');
          sock.write(Buffer.concat([Buffer.from([0x01, uBuf.length]), uBuf, Buffer.from([pBuf.length]), pBuf]));
          const authReply = await readBytes(2);
          if (authReply[1] !== 0x00) throw new Error('SOCKS5 代理认证失败');
        } else if (method !== 0x00) {
          throw new Error('SOCKS5 代理返回不支持的认证方式');
        }

        const cleanHost = String(targetHost || '').replace(/^\[|\]$/g, '');
        const ipVer = net.isIP(cleanHost);
        let addrPart;
        if (ipVer === 4) {
          addrPart = Buffer.from([0x01, ...cleanHost.split('.').map(Number)]);
        } else if (ipVer === 6) {
          addrPart = Buffer.concat([Buffer.from([0x04]), ipv6ToBytes(cleanHost)]);
        } else {
          const hostBuf = Buffer.from(cleanHost, 'utf8');
          if (!hostBuf.length || hostBuf.length > 255) throw new Error('SOCKS5 目标主机名无效');
          addrPart = Buffer.concat([Buffer.from([0x03, hostBuf.length]), hostBuf]);
        }
        const portBuf = Buffer.alloc(2);
        portBuf.writeUInt16BE(Number(targetPort), 0);
        sock.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00]), addrPart, portBuf]));

        const head = await readBytes(4);
        if (head[0] !== 0x05) throw new Error('SOCKS5 代理响应格式无效');
        if (head[1] !== 0x00) throw new Error('SOCKS5 代理连接失败 (代码 ' + head[1] + ')');
        const atyp = head[3];
        if (atyp === 0x01) {
          await readBytes(6);
        } else if (atyp === 0x04) {
          await readBytes(18);
        } else if (atyp === 0x03) {
          const lenBuf = await readBytes(1);
          await readBytes(lenBuf[0] + 2);
        } else {
          throw new Error('SOCKS5 代理返回未知地址类型');
        }

        if (settled) return;
        settled = true;
        cleanup();
        if (buf.length > 0) sock.unshift(buf);
        resolve(sock);
      } catch (err) {
        fail(err);
      }
    });
  });
}

// HTTP 代理 CONNECT 建隧道，返回已连通的原始 TCP Socket
function httpProxyConnect(proxy, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    const hostPort = formatHostForUrl(targetHost) + ':' + targetPort;
    const headers = { Host: hostPort, 'User-Agent': UA };
    if (proxy.auth) {
      headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(proxy.auth.username + ':' + proxy.auth.password).toString('base64');
    }
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    const connectReq = http.request({
      host: proxy.host,
      port: proxy.port,
      method: 'CONNECT',
      path: hostPort,
      headers,
      agent: false
    });
    connectReq.setTimeout(timeoutMs, () => connectReq.destroy(new Error('代理连接超时')));
    connectReq.on('error', fail);
    connectReq.on('connect', (res, socket, head) => {
      if (settled) { socket.destroy(); return; }
      if (res.statusCode !== 200) {
        socket.destroy();
        return fail(new Error('代理 CONNECT 失败 HTTP ' + res.statusCode));
      }
      settled = true;
      if (head && head.length > 0) socket.unshift(head);
      resolve(socket);
    });
    connectReq.end();
  });
}

async function requestViaTunnel(tunnelSock, target, o, timeoutMs) {
  const isHttps = target.protocol === 'https:';
  const cleanHost = target.hostname.replace(/^\[|\]$/g, '');
  const headers = buildHeaders(o, target);
  try {
    if (isHttps) {
      return await executeRequest(https, {
        hostname: cleanHost,
        port: Number(target.port) || 443,
        path: target.pathname + target.search,
        method: o.method || 'GET',
        headers,
        createConnection: () => {
          const tlsSock = tls.connect({
            socket: tunnelSock,
            servername: net.isIP(cleanHost) ? undefined : cleanHost,
            rejectUnauthorized: tlsRejectUnauthorized(o)
          });
          tlsSock.once('close', () => { if (!tunnelSock.destroyed) tunnelSock.destroy(); });
          return tlsSock;
        }
      }, o.body, timeoutMs);
    }
    return await executeRequest(http, {
      hostname: cleanHost,
      port: Number(target.port) || 80,
      path: target.pathname + target.search,
      method: o.method || 'GET',
      headers,
      createConnection: () => tunnelSock
    }, o.body, timeoutMs);
  } finally {
    if (!tunnelSock.destroyed) tunnelSock.destroy();
  }
}

// 单次尝试（指定是否走代理）
async function attempt(url, o, proxy) {
  const timeout = o.timeoutMs || 15000;
  const deadline = Date.now() + timeout;
  const u = new URL(url);
  const cleanHost = u.hostname.replace(/^\[|\]$/g, '');
  const targetPort = Number(u.port) || (u.protocol === 'https:' ? 443 : 80);

  if (proxy) {
    if (proxy.type === 'SOCKS5') {
      const sock = await socks5Connect(proxy, cleanHost, targetPort, timeout);
      const remaining = Math.max(1000, deadline - Date.now());
      return requestViaTunnel(sock, u, o, remaining);
    }
    if (u.protocol === 'https:') {
      const sock = await httpProxyConnect(proxy, cleanHost, targetPort, timeout);
      const remaining = Math.max(1000, deadline - Date.now());
      return requestViaTunnel(sock, u, o, remaining);
    }
    // Plain HTTP over HTTP proxy: absolute-URI request
    const extra = { Host: u.host };
    if (proxy.auth) {
      extra['Proxy-Authorization'] = 'Basic ' + Buffer.from(proxy.auth.username + ':' + proxy.auth.password).toString('base64');
    }
    return executeRequest(http, {
      host: proxy.host,
      port: proxy.port,
      method: o.method || 'GET',
      path: url,
      headers: buildHeaders(o, u, extra),
      agent: false
    }, o.body, timeout);
  }

  const headers = buildHeaders(o, u);
  if (u.protocol === 'https:') {
    return executeRequest(https, {
      hostname: cleanHost,
      port: targetPort,
      path: u.pathname + u.search,
      method: o.method || 'GET',
      headers,
      rejectUnauthorized: tlsRejectUnauthorized(o)
    }, o.body, timeout);
  }
  return executeRequest(http, {
    hostname: cleanHost,
    port: targetPort,
    path: u.pathname + u.search,
    method: o.method || 'GET',
    headers
  }, o.body, timeout);
}

// 统一入口：代理激活时优先走代理，失败自动回退直连
async function request(url, opts) {
  const o = opts ? { ...opts } : {};
  const u = new URL(url);
  const proxy = resolveActiveProxy(u, o);
  const order = proxy ? (o.noFallback ? [proxy] : [proxy, null]) : [null];
  let lastErr = null;
  for (let i = 0; i < order.length; i++) {
    try { return await attempt(url, o, order[i]); }
    catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('请求失败');
}

async function fetchText(url, opts) {
  const o = opts ? { ...opts } : {};
  if (o.headers) o.headers = { ...o.headers };
  let current = url;
  for (let hop = 0; hop <= 5; hop++) {
    const res = await request(current, o);
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers && res.headers.location) {
      if (hop === 5) throw new Error('重定向次数过多');
      current = new URL(res.headers.location, current).toString();
      if ([301, 302, 303].includes(res.status)) {
        if (o.method && !['GET', 'HEAD'].includes(String(o.method).toUpperCase())) {
          o.method = 'GET';
        }
        o.body = null;
        if (o.headers) {
          for (const k of Object.keys(o.headers)) {
            const low = k.toLowerCase();
            if (low === 'content-type' || low === 'content-length') delete o.headers[k];
          }
        }
      }
      continue;
    }
    if (res.status !== 200) throw new Error('HTTP ' + res.status);
    return res.body.toString('utf8');
  }
  throw new Error('重定向次数过多');
}

async function fetchJson(url, opts) {
  const o = opts ? { ...opts } : {};
  if (!o.accept) o.accept = 'application/json,text/plain,*/*;q=0.8';
  const text = await fetchText(url, o);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error('返回内容不是 JSON');
  }
}

module.exports = {
  request,
  fetchText,
  fetchJson,
  proxyRules,
  envProxy,
  detectSystemProxy,
  parseProxyString,
  clearProxyCache,
  UA
};
