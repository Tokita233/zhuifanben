const path = require('node:path');
const defaults = Object.freeze({
  root: 'D:\\Anime',
  player: 'C:\\Program Files\\dandanplay\\dandanplay.exe',
  qb: 'http://127.0.0.1:8080'
});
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
  let address = input.qb == null || input.qb === '' ? defaults.qb : String(input.qb);
  if (!address.includes('://')) address = 'http://' + address;
  let endpoint;
  try { endpoint = new URL(address); } catch { throw new Error('qBittorrent 地址格式不正确'); }
  if (!['http:', 'https:'].includes(endpoint.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)
      || endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) {
    throw new Error('请使用本机 qBittorrent Web UI 地址，不含账号、密码或路径');
  }
  return { root, player, qb: endpoint.origin };
}
module.exports = { defaults, normalize };
