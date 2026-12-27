const path = require('node:path');
const defaults = Object.freeze({
  root: 'D:\\Anime',
  player: 'C:\\Program Files\\dandanplay\\dandanplay.exe',
  qb: 'http://127.0.0.1:8080'
});

function isLoopbackHost(hostname) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

function isLanHost(hostname) {
  if (isLoopbackHost(hostname)) return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (ipv4) {
    const octets = ipv4.slice(1).map(Number);
    if (octets.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = octets;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.local$/i.test(hostname)) {
    return true;
  }
  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(hostname) && !/^\d+$/.test(hostname)) {
    return true;
  }
  return false;
}

function normalize(input = {}) {
  input = input && typeof input === 'object' ? input : {};
  function local(value, fallback) {
    if (value == null || value === '') return fallback;
    if (typeof value !== 'string' || !/^[a-z]:[\\/]/i.test(value) || /[\x00-\x1f]/.test(value) || value.slice(2).includes(':')) {
      throw new Error('请输入以盘符开头的本地路径');
    }
    return path.win32.normalize(value);
  }
  const root = local(input.root, defaults.root);
  const player = local(input.player, defaults.player);
  if (!/\.exe$/i.test(player)) throw new Error('请选择播放器的 .exe 文件');
  const allowLan = input.allowLan === true;
  let address = input.qb == null || input.qb === '' ? defaults.qb : String(input.qb);
  if (!address.includes('://')) address = 'http://' + address;
  let endpoint;
  try { endpoint = new URL(address); } catch { throw new Error('qBittorrent 地址格式不正确'); }
  const hostAllowed = allowLan ? isLanHost(endpoint.hostname) : isLoopbackHost(endpoint.hostname);
  if (!['http:', 'https:'].includes(endpoint.protocol) || !hostAllowed
      || endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error(allowLan
      ? '请使用本机或局域网 qBittorrent Web UI 地址，不含账号、密码或路径'
      : '请使用本机 qBittorrent Web UI 地址，不含账号、密码或路径');
  }
  let qbUser = '';
  if (input.qbUser != null && input.qbUser !== '') {
    if (typeof input.qbUser !== 'string' || /[\x00-\x1f]/.test(input.qbUser) || input.qbUser.length > 128) {
      throw new Error('qBittorrent 用户名格式不正确');
    }
    qbUser = input.qbUser.trim();
  }
  let qbPass = '';
  if (input.qbPass != null && input.qbPass !== '') {
    if (typeof input.qbPass !== 'string' || /[\x00-\x1f]/.test(input.qbPass) || input.qbPass.length > 256) {
      throw new Error('qBittorrent 密码格式不正确');
    }
    qbPass = input.qbPass;
  }
  const result = { root, player, qb: endpoint.origin };
  if (allowLan) result.allowLan = true;
  if (qbUser) result.qbUser = qbUser;
  if (qbPass) result.qbPass = qbPass;
  return result;
}
module.exports = { defaults, normalize };
