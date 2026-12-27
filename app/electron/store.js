// 简单的 JSON 文件存储：原子写入，避免写坏文件
// 可选自动备份：每次覆盖前，把上一份内容留档到同目录的 backups/ 下（节流 + 滚动清理），
// 这样即使程序逻辑出错、或误操作清空，也能把最近的数据捞回来。
const fs = require('fs');
const path = require('path');

const KEEP = 20;                    // 最多保留多少份快照
const THROTTLE_MS = 3 * 60 * 1000;  // 至少间隔 3 分钟才留一份，避免频繁写盘
const RETRY_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);
const sleepBuf = typeof SharedArrayBuffer === 'function' ? new Int32Array(new SharedArrayBuffer(4)) : null;
let tmpSeq = 0;

function syncDelay(ms) {
  if (sleepBuf) {
    try { Atomics.wait(sleepBuf, 0, 0, ms); return; } catch { /* 回退忙等 */ }
  }
  const end = Date.now() + ms;
  while (Date.now() < end) { /* 忽略 */ }
}

function uniqueTmp(file) {
  tmpSeq = (tmpSeq + 1) % 1000000;
  return file + '.' + process.pid + '.' + Date.now() + '.' + tmpSeq + '.tmp';
}

function renameWithRetry(tmp, target, tries = 4) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      fs.renameSync(tmp, target);
      return;
    } catch (e) {
      err = e;
      if (i + 1 < tries && e && RETRY_CODES.has(e.code)) {
        syncDelay(30 * (i + 1));
        continue;
      }
      throw e;
    }
  }
  throw err;
}

function atomicWriteJson(target, value) {
  const tmp = uniqueTmp(target);
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    renameWithRetry(tmp, target, 4);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* 忽略 */ }
    throw e;
  }
}

class Store {
  constructor(file, opts) {
    this.file = file;
    this.backup = !!(opts && opts.backup);
    this.prefix = (opts && opts.prefix) || path.basename(file, '.json');
  }

  read() {
    try {
      const txt = fs.readFileSync(this.file, 'utf8');
      const data = JSON.parse(txt);
      return data && typeof data === 'object' ? data : null;
    } catch (e) {
      return null;
    }
  }

  backupDir() {
    return path.join(path.dirname(this.file), 'backups');
  }

  // 覆盖写入前先把现有内容留档
  snapshot(force) {
    if (!this.backup) return;
    try {
      if (!fs.existsSync(this.file)) return;
      if (fs.statSync(this.file).size < 8) return;   // 空文件不值得留
      const dir = this.backupDir();
      fs.mkdirSync(dir, { recursive: true });
      const list = this.listBackups();
      if (!force && list.length) {
        if (Date.now() - list[list.length - 1].mtime < THROTTLE_MS) return;
      }
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const name = this.prefix + '-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
        + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '-' + String(d.getMilliseconds()).padStart(3, '0') + '.json';
      const dest=path.join(dir,name);
      if(this.bundle){
        const data=this.read();
        if(!Array.isArray(data?.tasks))throw Error('原数据无法读取');
        atomicWriteJson(dest,this.bundle(data));
      }else fs.copyFileSync(this.file,dest);
      this.trim();
    } catch (e) {
      if (force) throw e; // 清空、重置和还原前必须成功备份，失败时停止覆盖。
    }
  }

  trim() {
    try {
      const dir = this.backupDir();
      const list = fs.readdirSync(dir)
        .filter((f) => f.indexOf(this.prefix + '-') === 0 && /\.json$/.test(f))
        .sort();
      while (list.length > KEEP) {
        const f = list.shift();
        try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* 忽略 */ }
      }
    } catch (e) { /* 忽略 */ }
  }

  listBackups() {
    try {
      const dir = this.backupDir();
      return fs.readdirSync(dir)
        .filter((f) => f.indexOf(this.prefix + '-') === 0 && /\.json$/.test(f))
        .sort()
        .map((f) => {
          const full = path.join(dir, f);
          return { name: f, path: full, size: fs.statSync(full).size, mtime: fs.statSync(full).mtimeMs };
        });
    } catch (e) {
      return [];
    }
  }

  write(data, opts) {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    if(!opts?.skipSnapshot)this.snapshot(!!opts?.forceBackup);
    atomicWriteJson(this.file, data);
    return true;
  }
}

module.exports = Store;
