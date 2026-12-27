const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const zlib = require('node:zlib');

const netproxy = require('./netproxy');
const mikan = require('./mikan');
const anilist = require('./anilist');
const ag = require('./ag');
const yuc = require('./yuc');

function listenServer(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      const addr = server.address();
      resolve({ server, port: addr.port, base: 'http://127.0.0.1:' + addr.port });
    });
  });
}

function closeServer(server, sockets) {
  return new Promise((resolve) => {
    if (!server) return resolve();
    if (sockets) {
      for (const s of sockets) s.destroy();
      sockets.clear();
    }
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    server.close(() => resolve());
  });
}

function createSelfSignedCert() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const derLen = (n) => (n < 128 ? Buffer.from([n])
    : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 0xff]));
  const der = (tag, body) => Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
  const seq = (...parts) => der(0x30, Buffer.concat(parts));
  const oid = (...bytes) => der(0x06, Buffer.from(bytes));
  const int = (bytes) => der(0x02, Buffer.from(bytes));
  const utc = (s) => der(0x17, Buffer.from(s, 'ascii'));
  const bitStr = (b) => der(0x03, Buffer.concat([Buffer.from([0x00]), b]));
  const algId = seq(oid(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02)); // ecdsa-with-SHA256
  const cn = seq(der(0x31, seq(oid(0x55, 0x04, 0x03), der(0x0c, Buffer.from('localhost')))));
  const validity = seq(utc('250101000000Z'), utc('350101000000Z'));
  const tbs = seq(int([0x01]), algId, cn, validity, cn, spki);
  const sig = crypto.sign('sha256', tbs, privateKey);
  const certDer = seq(tbs, algId, bitStr(sig));
  const cert = '-----BEGIN CERTIFICATE-----\n'
    + certDer.toString('base64').replace(/.{1,64}/g, '$&\n')
    + '-----END CERTIFICATE-----\n';
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert };
}

async function getUnusedPort() {
  const srv = net.createServer();
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  await closeServer(srv);
  return port;
}

describe('netproxy.parseProxyString', () => {
  it('parses HTTP, HTTPS, plain host:port, and IPv6 proxy strings', () => {
    assert.deepEqual(netproxy.parseProxyString('http://127.0.0.1:7890'), {
      type: 'HTTP', host: '127.0.0.1', port: 7890, url: 'http://127.0.0.1:7890'
    });
    assert.deepEqual(netproxy.parseProxyString('http://127.0.0.1:7890/'), {
      type: 'HTTP', host: '127.0.0.1', port: 7890, url: 'http://127.0.0.1:7890'
    });
    assert.deepEqual(netproxy.parseProxyString('https://proxy.example.com:8443'), {
      type: 'HTTP', host: 'proxy.example.com', port: 8443, url: 'https://proxy.example.com:8443'
    });
    assert.deepEqual(netproxy.parseProxyString('https://proxy.example.com:80'), {
      type: 'HTTP', host: 'proxy.example.com', port: 80, url: 'https://proxy.example.com:80'
    });
    assert.deepEqual(netproxy.parseProxyString('127.0.0.1:7890'), {
      type: 'HTTP', host: '127.0.0.1', port: 7890, url: 'http://127.0.0.1:7890'
    });
    assert.deepEqual(netproxy.parseProxyString('[::1]:7890'), {
      type: 'HTTP', host: '::1', port: 7890, url: 'http://[::1]:7890'
    });
    assert.deepEqual(netproxy.parseProxyString('http://alice:s3cr3t@127.0.0.1:7890'), {
      type: 'HTTP',
      host: '127.0.0.1',
      port: 7890,
      url: 'http://127.0.0.1:7890',
      auth: { username: 'alice', password: 's3cr3t' }
    });
  });

  it('parses SOCKS5 proxy strings (socks5://, socks5h://, socks://, socks=...)', () => {
    assert.deepEqual(netproxy.parseProxyString('socks5://127.0.0.1:1080'), {
      type: 'SOCKS5', host: '127.0.0.1', port: 1080, url: 'socks5://127.0.0.1:1080'
    });
    assert.deepEqual(netproxy.parseProxyString('socks5h://127.0.0.1:1080'), {
      type: 'SOCKS5', host: '127.0.0.1', port: 1080, url: 'socks5://127.0.0.1:1080'
    });
    assert.deepEqual(netproxy.parseProxyString('socks://127.0.0.1:80'), {
      type: 'SOCKS5', host: '127.0.0.1', port: 80, url: 'socks5://127.0.0.1:80'
    });
    assert.deepEqual(netproxy.parseProxyString('socks=127.0.0.1:10808'), {
      type: 'SOCKS5', host: '127.0.0.1', port: 10808, url: 'socks5://127.0.0.1:10808'
    });
  });

  it('parses Windows multi-protocol ProxyServer strings (http=...;https=...;socks=...)', () => {
    const multi = 'http=127.0.0.1:7890;https=127.0.0.1:7891;ftp=127.0.0.1:7892';
    assert.deepEqual(netproxy.parseProxyString(multi, 'https:'), {
      type: 'HTTP', host: '127.0.0.1', port: 7891, url: 'http://127.0.0.1:7891'
    });
    assert.deepEqual(netproxy.parseProxyString(multi, 'http:'), {
      type: 'HTTP', host: '127.0.0.1', port: 7890, url: 'http://127.0.0.1:7890'
    });
    assert.deepEqual(netproxy.parseProxyString('http=http://127.0.0.1:7890;socks=127.0.0.1:7891', 'https:'), {
      type: 'HTTP', host: '127.0.0.1', port: 7890, url: 'http://127.0.0.1:7890'
    });
    assert.deepEqual(netproxy.parseProxyString('ftp=127.0.0.1:2121;socks=127.0.0.1:1080', 'https:'), {
      type: 'SOCKS5', host: '127.0.0.1', port: 1080, url: 'socks5://127.0.0.1:1080'
    });
  });

  it('rejects invalid proxy strings cleanly', () => {
    const invalids = [
      '', '   ', null, undefined, 123,
      'not-a-proxy', '127.0.0.1', ':7890',
      '127.0.0.1:0', '127.0.0.1:65536', '127.0.0.1:-1', '127.0.0.1:abc',
      'ftp://127.0.0.1:21', 'socks4://127.0.0.1:1080', 'http://', 'socks5://127.0.0.1',
      'http://:8080', 'bad host:8080', 'http=invalid;https=also-bad'
    ];
    for (const s of invalids) {
      assert.equal(netproxy.parseProxyString(s), null, 'expected null for ' + JSON.stringify(s));
    }
  });

  it('detectSystemProxy falls back to env vars and respects NO_PROXY', () => {
    netproxy.clearProxyCache();
    const p1 = netproxy.detectSystemProxy({
      skipRegistry: true,
      protocol: 'https:',
      env: { HTTPS_PROXY: 'http://127.0.0.1:7890' }
    });
    assert.deepEqual(p1, {
      type: 'HTTP', host: '127.0.0.1', port: 7890, url: 'http://127.0.0.1:7890', source: 'env'
    });

    const p2 = netproxy.detectSystemProxy({
      skipRegistry: true,
      protocol: 'http:',
      env: { ALL_PROXY: 'socks5://127.0.0.1:1080' }
    });
    assert.deepEqual(p2, {
      type: 'SOCKS5', host: '127.0.0.1', port: 1080, url: 'socks5://127.0.0.1:1080', source: 'env'
    });

    const bypassed = netproxy.detectSystemProxy({
      skipRegistry: true,
      protocol: 'http:',
      hostname: 'api.internal.local',
      env: { HTTP_PROXY: 'http://127.0.0.1:7890', NO_PROXY: 'localhost,.internal.local' }
    });
    assert.equal(bypassed, null);
  });
});

describe('netproxy HTTP/Proxy requests', () => {
  const savedEnv = {};
  const envKeys = ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy', 'NO_PROXY', 'no_proxy', 'ZFB_INSECURE_TLS'];

  afterEach(() => {
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    netproxy.clearProxyCache();
  });

  for (const k of envKeys) savedEnv[k] = process.env[k];

  it('handles fetchText, fetchJson, 302 redirects, gzip/deflate, non-mutation of opts, and 12MB cap', async () => {
    const received = [];
    const srv = http.createServer((req, res) => {
      received.push({ method: req.method, url: req.url, ct: req.headers['content-type'] });
      if (req.url === '/hello') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('你好，追番本');
        return;
      }
      if (req.url === '/redirect-text') {
        res.writeHead(302, { Location: '/hello' });
        res.end();
        return;
      }
      if (req.url === '/redirect-json') {
        res.writeHead(302, { Location: '/data.json' });
        res.end();
        return;
      }
      if (req.url === '/data.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, count: 42 }));
        return;
      }
      if (req.url === '/not-json') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html>not json</html>');
        return;
      }
      if (req.url === '/loop') {
        res.writeHead(302, { Location: '/loop' });
        res.end();
        return;
      }
      if (req.url === '/gzip') {
        const gz = zlib.gzipSync(Buffer.from('{"compressed":"gzip"}'));
        res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' });
        res.end(gz);
        return;
      }
      if (req.url === '/deflate') {
        const df = zlib.deflateSync(Buffer.from('deflate-ok'));
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Encoding': 'deflate' });
        res.end(df);
        return;
      }
      if (req.url === '/too-big') {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        const chunk = Buffer.alloc(1024 * 1024, 0x41);
        for (let i = 0; i < 13; i++) res.write(chunk);
        res.end();
        return;
      }
      res.writeHead(404);
      res.end('missing');
    });

    const { base } = await listenServer(srv);
    try {
      // Clear proxy env so direct local tests are deterministic
      for (const k of envKeys) delete process.env[k];

      // 1) Plain text
      assert.equal(await netproxy.fetchText(base + '/hello', { noProxy: true }), '你好，追番本');

      // 2) 302 redirect does NOT mutate caller's opts object (including POST -> GET & body/headers)
      const callerHeaders = { 'Content-Type': 'application/json', 'X-Custom': '1' };
      const callerOpts = { method: 'POST', body: '{"a":1}', headers: callerHeaders, noProxy: true, timeoutMs: 5000 };
      const txt = await netproxy.fetchText(base + '/redirect-text', callerOpts);
      assert.equal(txt, '你好，追番本');
      assert.equal(callerOpts.method, 'POST');
      assert.equal(callerOpts.body, '{"a":1}');
      assert.equal(callerOpts.headers['Content-Type'], 'application/json');
      assert.equal(callerOpts.headers['X-Custom'], '1');

      // 3) fetchJson follows 302 redirects and preserves invalid-JSON error
      const j = await netproxy.fetchJson(base + '/redirect-json', { noProxy: true });
      assert.deepEqual(j, { ok: true, count: 42 });
      await assert.rejects(() => netproxy.fetchJson(base + '/not-json', { noProxy: true }), /返回内容不是 JSON/);
      await assert.rejects(() => netproxy.fetchJson(base + '/missing', { noProxy: true }), /HTTP 404/);

      // 4) Redirect loop cap (> 5 hops)
      await assert.rejects(() => netproxy.fetchText(base + '/loop', { noProxy: true }), /重定向次数过多/);

      // 5) gzip & deflate decompression
      assert.deepEqual(await netproxy.fetchJson(base + '/gzip', { noProxy: true }), { compressed: 'gzip' });
      assert.equal(await netproxy.fetchText(base + '/deflate', { noProxy: true }), 'deflate-ok');

      // 6) 12 MB response size guard
      await assert.rejects(() => netproxy.fetchText(base + '/too-big', { noProxy: true }), /响应体过大/);
    } finally {
      await closeServer(srv);
    }
  });

  it('forwards HTTP requests through a local HTTP proxy and falls back to direct when proxy fails', async () => {
    const targetSrv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ via: req.headers['x-proxied-by'] || 'direct', path: req.url, host: req.headers.host }));
    });
    const proxiedUrls = [];
    const proxySrv = http.createServer((req, res) => {
      proxiedUrls.push(req.url);
      const u = new URL(req.url);
      const up = http.request({
        hostname: u.hostname,
        port: u.port || 80,
        path: u.pathname + u.search,
        method: req.method,
        headers: { ...req.headers, 'x-proxied-by': 'local-http-proxy' }
      }, (upRes) => {
        res.writeHead(upRes.statusCode || 200, upRes.headers);
        upRes.pipe(res);
      });
      up.on('error', (err) => { res.writeHead(502); res.end(err.message); });
      req.pipe(up);
    });

    const target = await listenServer(targetSrv);
    const proxy = await listenServer(proxySrv);
    const deadPort = await getUnusedPort();
    try {
      for (const k of envKeys) delete process.env[k];
      process.env.HTTP_PROXY = proxy.base;

      assert.equal(netproxy.envProxy('http:'), proxy.base);
      assert.equal(netproxy.proxyRules(), proxy.base);

      const data = await netproxy.fetchJson(target.base + '/proxied-check');
      assert.equal(data.via, 'local-http-proxy');
      assert.equal(data.path, '/proxied-check');
      assert.equal(proxiedUrls.length, 1);
      assert.equal(proxiedUrls[0], target.base + '/proxied-check');

      // Dead proxy must auto-fallback to direct connection
      process.env.HTTP_PROXY = 'http://127.0.0.1:' + deadPort;
      const fallbackData = await netproxy.fetchJson(target.base + '/fallback-check', { timeoutMs: 3000 });
      assert.equal(fallbackData.via, 'direct');
      assert.equal(fallbackData.path, '/fallback-check');
    } finally {
      await closeServer(proxySrv);
      await closeServer(targetSrv);
    }
  });

  it('forwards HTTP requests through a local SOCKS5 proxy', async () => {
    const targetSrv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, path: req.url }));
    });
    const socksHits = [];
    const socksClients = new Set();
    const socksSrv = net.createServer((client) => {
      socksClients.add(client);
      let stage = 0;
      let buf = Buffer.alloc(0);
      let upstream = null;
      client.on('data', (chunk) => {
        if (stage === 2) { if (upstream) upstream.write(chunk); return; }
        buf = Buffer.concat([buf, chunk]);
        if (stage === 0) {
          if (buf.length < 2) return;
          const nmethods = buf[1];
          if (buf.length < 2 + nmethods) return;
          assert.equal(buf[0], 0x05);
          buf = buf.subarray(2 + nmethods);
          stage = 1;
          client.write(Buffer.from([0x05, 0x00]));
        }
        if (stage === 1 && buf.length >= 4) {
          assert.equal(buf[0], 0x05);
          assert.equal(buf[1], 0x01); // CONNECT
          const atyp = buf[3];
          let host = '';
          let offset = 4;
          if (atyp === 0x01) {
            if (buf.length < 10) return;
            host = Array.from(buf.subarray(4, 8)).join('.');
            offset = 8;
          } else if (atyp === 0x03) {
            if (buf.length < 5) return;
            const len = buf[4];
            if (buf.length < 5 + len + 2) return;
            host = buf.subarray(5, 5 + len).toString('utf8');
            offset = 5 + len;
          } else {
            client.destroy();
            return;
          }
          const port = buf.readUInt16BE(offset);
          const leftover = buf.subarray(offset + 2);
          buf = Buffer.alloc(0);
          socksHits.push({ atyp, host, port });
          stage = 2;
          upstream = net.connect({ host, port }, () => {
            client.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 127, 0, 0, 1, 0, 0]));
            if (leftover.length) upstream.write(leftover);
            upstream.pipe(client);
          });
          upstream.on('error', () => client.destroy());
          upstream.on('close', () => client.destroy());
        }
      });
      client.on('end', () => { if (upstream) upstream.end(); });
      client.on('close', () => { socksClients.delete(client); if (upstream) upstream.destroy(); });
      client.on('error', () => { if (upstream) upstream.destroy(); });
    });

    const target = await listenServer(targetSrv);
    const { key, cert } = createSelfSignedCert();
    const httpsTargetSrv = https.createServer({ key, cert }, (req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, tls: true, path: req.url }));
    });
    const httpsTarget = await listenServer(httpsTargetSrv);
    const socks = await listenServer(socksSrv);
    try {
      for (const k of envKeys) delete process.env[k];
      // 1) HTTP over SOCKS5 (IPv4 ATYP 0x01)
      const data = await netproxy.fetchJson(target.base + '/via-socks5', {
        proxy: 'socks5://127.0.0.1:' + socks.port,
        noFallback: true
      });
      assert.deepEqual(data, { ok: true, path: '/via-socks5' });
      assert.equal(socksHits.length, 1);
      assert.equal(socksHits[0].atyp, 0x01);
      assert.equal(socksHits[0].host, '127.0.0.1');
      assert.equal(socksHits[0].port, target.port);

      // 2) HTTPS over SOCKS5 (Domain ATYP 0x03 via localhost)
      process.env.ZFB_INSECURE_TLS = '1';
      const tlsData = await netproxy.fetchJson('https://localhost:' + httpsTarget.port + '/tls-socks5', {
        proxy: 'socks5://127.0.0.1:' + socks.port,
        noFallback: true
      });
      assert.deepEqual(tlsData, { ok: true, tls: true, path: '/tls-socks5' });
      assert.equal(socksHits.length, 2);
      assert.equal(socksHits[1].atyp, 0x03);
      assert.equal(socksHits[1].host, 'localhost');
      assert.equal(socksHits[1].port, httpsTarget.port);
    } finally {
      await closeServer(socksSrv, socksClients);
      await closeServer(httpsTargetSrv);
      await closeServer(targetSrv);
    }
  });

  it('enforces strict TLS by default, supports ZFB_INSECURE_TLS=1, and tunnels HTTPS over HTTP CONNECT without duplicating Content-Type', async () => {
    const { key, cert } = createSelfSignedCert();
    const seenHeaders = [];
    const httpsSrv = https.createServer({ key, cert }, (req, res) => {
      seenHeaders.push({ raw: req.rawHeaders, ct: req.headers['content-type'] });
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        // Use chunked transfer encoding to verify Node's built-in parser handles chunks over tunnel
        res.writeHead(200, { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' });
        res.write('{"echo":');
        res.write(body || 'null');
        res.end(',"tls":true}');
      });
    });

    const connectTargets = [];
    const tunnelClients = new Set();
    const connectProxy = http.createServer((req, res) => { res.writeHead(405); res.end(); });
    connectProxy.on('connect', (req, clientSock, head) => {
      connectTargets.push(req.url);
      tunnelClients.add(clientSock);
      const [host, portStr] = req.url.split(':');
      const up = net.connect(Number(portStr), host, () => {
        clientSock.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head && head.length) up.write(head);
        up.pipe(clientSock);
        clientSock.pipe(up);
      });
      up.on('error', () => clientSock.destroy());
      clientSock.on('error', () => up.destroy());
      clientSock.on('close', () => { tunnelClients.delete(clientSock); up.destroy(); });
    });

    const tlsTarget = await listenServer(httpsSrv);
    const proxy = await listenServer(connectProxy);
    const httpsBase = 'https://127.0.0.1:' + tlsTarget.port;
    try {
      for (const k of envKeys) delete process.env[k];

      // 1) Strict TLS by default MUST reject self-signed certificate
      await assert.rejects(
        () => netproxy.fetchJson(httpsBase + '/strict', { noProxy: true, timeoutMs: 3000 }),
        /self-signed|certificate|DEPTH_ZERO_SELF_SIGNED_CERT/i
      );

      // 2) ZFB_INSECURE_TLS=1 opts out of TLS verification; POST over HTTP CONNECT tunnel
      process.env.ZFB_INSECURE_TLS = '1';
      const data = await netproxy.fetchJson(httpsBase + '/graphql', {
        method: 'POST',
        body: JSON.stringify({ q: 'frieren' }),
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        proxy: proxy.base,
        noFallback: true,
        timeoutMs: 3000
      });
      assert.deepEqual(data, { echo: { q: 'frieren' }, tls: true });
      assert.equal(connectTargets.length, 1);
      assert.equal(connectTargets[0], '127.0.0.1:' + tlsTarget.port);

      // Verify Content-Type was NOT duplicated
      assert.equal(seenHeaders.length, 1);
      const ctCount = seenHeaders[0].raw.filter((h, i) => i % 2 === 0 && h.toLowerCase() === 'content-type').length;
      assert.equal(ctCount, 1);
      assert.equal(seenHeaders[0].ct, 'application/json; charset=utf-8');

      // 3) Strict TLS ALSO enforced over HTTP CONNECT tunnel when ZFB_INSECURE_TLS is unset
      delete process.env.ZFB_INSECURE_TLS;
      await assert.rejects(
        () => netproxy.fetchJson(httpsBase + '/strict-via-connect', { proxy: proxy.base, noFallback: true, timeoutMs: 3000 }),
        /self-signed|certificate|DEPTH_ZERO_SELF_SIGNED_CERT/i
      );
      assert.equal(connectTargets.length, 2);
    } finally {
      await closeServer(connectProxy, tunnelClients);
      await closeServer(httpsSrv);
    }
  });
});

describe('mikan.isNetworkError and mirror failover', () => {
  afterEach(() => {
    mikan.resetLastGoodSite();
  });

  it('classifies network/proxy/TLS/timeout errors vs HTTP 404/JSON errors', () => {
    const netErrors = [
      Object.assign(new Error('getaddrinfo ENOTFOUND mikanani.me'), { code: 'ENOTFOUND' }),
      Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:443'), { code: 'ECONNREFUSED' }),
      Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }),
      Object.assign(new Error('connect EHOSTUNREACH'), { code: 'EHOSTUNREACH' }),
      Object.assign(new Error('connect ENETUNREACH'), { code: 'ENETUNREACH' }),
      Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' }),
      new Error('socket hang up'),
      new Error('请求超时'),
      new Error('代理连接超时'),
      new Error('代理 CONNECT 失败 HTTP 502'),
      new Error('SOCKS5 代理连接失败 (代码 5)'),
      new Error('Client network socket disconnected before secure TLS connection was established'),
      new Error('unable to verify the first certificate')
    ];
    for (const e of netErrors) {
      assert.equal(mikan.isNetworkError(e), true, 'expected network error for: ' + e.message);
    }

    const nonNetErrors = [
      new Error('HTTP 404'),
      new Error('HTTP 405'),
      new Error('HTTP 501'),
      new Error('API 返回格式无效'),
      new Error('返回内容不是 JSON'),
      new SyntaxError('Unexpected token < in JSON at position 0')
    ];
    for (const e of nonNetErrors) {
      assert.equal(mikan.isNetworkError(e), false, 'expected non-network error for: ' + e.message);
    }
  });

  it('skips HTML fallback on dead mirror, fails over to healthy mirror, and remembers lastGoodSite', async () => {
    const deadPort = await getUnusedPort();
    const deadBase = 'http://127.0.0.1:' + deadPort;
    const hash = 'a'.repeat(40);
    const hits = [];

    const goodSrv = http.createServer((req, res) => {
      hits.push(req.url);
      if (req.url.startsWith('/api/v1/search')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          page: 1, pageSize: 10, total: 1, hasMore: false,
          items: [{
            title: '[TestSub] Demo - 01 [1080p]',
            hash,
            size: '300 MB',
            publishedAt: '2026-12-20T10:00:00',
            magnetUrl: 'magnet:?xt=urn:btih:' + hash,
            bangumiId: 100,
            bangumiTitle: 'Demo',
            subtitleGroupId: 5,
            subtitleGroupName: 'TestSub'
          }]
        }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const slowDeadHits = [];
    const noApiSrv = http.createServer((req, res) => {
      slowDeadHits.push(req.url);
      if (req.url.startsWith('/api/v1/search')) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      if (req.url.startsWith('/Home/Search')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<tr class="js-search-results-row"><a class="magnet-link-wrap" href="/Home/Episode/' + hash + '">[HTMLSub] Demo - 02</a><a data-magnet="magnet:?xt=urn:btih:' + hash + '"></a></tr>');
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const emptyApiSrv = http.createServer((req, res) => {
      if (req.url.startsWith('/api/v1/search')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ page: 1, pageSize: 10, total: 0, hasMore: false, items: [] }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const good = await listenServer(goodSrv);
    const noApi = await listenServer(noApiSrv);
    const emptyApi = await listenServer(emptyApiSrv);
    try {
      // 1) Dead mirror -> immediately fails over to good mirror and sets lastGoodSite
      const r1 = await mikan.searchResource('Demo', { sites: [deadBase, good.base], timeoutMs: 2000 });
      assert.equal(r1.ok, true);
      assert.equal(r1.reachable, true);
      assert.equal(r1.api, true);
      assert.equal(r1.site, good.base);
      assert.equal(r1.list.length, 1);
      assert.equal(mikan.getLastGoodSite(), good.base);

      // 2) Second call prioritizes lastGoodSite (good.base) directly without hitting deadBase
      const r2 = await mikan.searchResource('Demo', { sites: [deadBase, good.base], timeoutMs: 2000 });
      assert.equal(r2.ok, true);
      assert.equal(r2.site, good.base);
      assert.equal(hits.length, 2);

      // 3) Mirror returning 404 on API v1 DOES fall back to HTML on the same site
      mikan.resetLastGoodSite();
      const r3 = await mikan.searchResource('Demo', { site: noApi.base, timeoutMs: 2000 });
      assert.equal(r3.ok, true);
      assert.equal(r3.api, false);
      assert.equal(r3.site, noApi.base);
      assert.equal(r3.list[0].title, '[HTMLSub] Demo - 02');
      assert.equal(slowDeadHits.length, 2);
      assert.ok(slowDeadHits[0].startsWith('/api/v1/search'));
      assert.ok(slowDeadHits[1].startsWith('/Home/Search'));

      // 4) API v1 returning 200 with 0 items marks reachable: true and updates lastGoodSite
      mikan.resetLastGoodSite();
      const r4 = await mikan.searchResource('NothingHere', { site: emptyApi.base, timeoutMs: 2000 });
      assert.equal(r4.ok, false);
      assert.equal(r4.reachable, true);
      assert.equal(r4.api, true);
      assert.equal(r4.site, emptyApi.base);
      assert.equal(r4.error, '没有搜到结果');
      assert.equal(mikan.getLastGoodSite(), emptyApi.base);
    } finally {
      await closeServer(goodSrv);
      await closeServer(noApiSrv);
      await closeServer(emptyApiSrv);
    }
  });
});

describe('anilist / ag / yuc exports and helpers', () => {
  it('anilist.pick matches synonyms and preserves metadata fields', () => {
    const sample = [{
      id: 1,
      native: 'ダンダダン',
      romaji: 'Dandadan',
      english: 'DAN DA DAN',
      synonyms: ['胆大党'],
      startDate: '2024-10-04',
      episodes: 12,
      score: 8.5,
      status: 'FINISHED',
      genres: ['Action', 'Comedy'],
      season: 'FALL',
      seasonYear: 2024,
      cover: 'https://example.invalid/cover.jpg'
    }];
    assert.equal(anilist.pick(sample, '胆大党')?.id, 1);
    assert.equal(anilist.pick(sample, 'ダンダダン')?.id, 1);
    assert.equal(typeof ag.enrichTitle, 'function');
    assert.equal(yuc.UA, netproxy.UA);
  });
});
