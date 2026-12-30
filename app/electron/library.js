const fs = require('fs')
const episodes=require('../episodes')
const path = require('path')
const { execFile, spawn } = require('child_process')
const config = require('./library-config');
let {root, player, qb: endpoint}=config.defaults
let allowLan = false, qbUser = '', qbPass = '', qbCookie = '', qbLoginPending = null
const key = f => path.resolve(f).toLowerCase()
const video = /\.(mkv|mp4|avi|webm|mov|m4v|ts|flv|rmvb|wmv)$/i
const subtitle = /\.(ass|srt|ssa|sup|vtt|sub)$/i
const subtitleStrip = /(?:\.[a-z&_-]+)?\.(ass|srt|ssa|sup|vtt|sub)$/i
const parse = file => episodes.parseFile(file)
let allowed = new Set(), history = new Map(), lastRead = 0

let watcher = null, watcherRoot = '', fsDirty = true, cachedRawFiles = null, cachedSubs = new Set(), lastWalkTime = 0, lastIncompleteKey = ''
function closeWatcher() {
  if (watcher) {
    try { watcher.close() } catch {}
    watcher = null
    watcherRoot = ''
  }
}
function ensureWatcher() {
  if (watcher && watcherRoot === root) return
  closeWatcher()
  try {
    if (!fs.existsSync(root)) return
    const w = fs.watch(root, { recursive: true }, () => { fsDirty = true })
    w.on('error', () => {
      fsDirty = true
      if (watcher === w) closeWatcher()
    })
    if (typeof w.unref === 'function') w.unref()
    watcher = w
    watcherRoot = root
  } catch {
    watcher = null
    watcherRoot = ''
  }
}
process.once('exit', closeWatcher)

function extractSid(headers) {
  const cookies = typeof headers?.getSetCookie === 'function'
    ? headers.getSetCookie()
    : [headers?.get?.('set-cookie') || '']
  for (const c of cookies) {
    const m = /(?:^|[,\s;])(SID=[^;\s,]+)/i.exec(String(c || ''))
    if (m) return m[1]
  }
  return ''
}

async function qbLogin(base, user, pass, shared) {
  if (shared && qbLoginPending) return qbLoginPending
  const run = (async () => {
    try {
      const res = await fetch(base + '/api/v2/auth/login', {
        method: 'POST',
        headers: { Referer: base + '/' },
        body: new URLSearchParams({ username: user, password: pass }),
        signal: AbortSignal.timeout(4000),
        redirect: 'error'
      })
      const sid = extractSid(res.headers)
      const text = await res.text().catch(() => '')
      if (!res.ok || !sid || (text && !/^ok\.?$/i.test(text.trim()))) return ''
      if (shared && base === endpoint && user === qbUser && pass === qbPass) qbCookie = sid
      return sid
    } catch {
      return ''
    }
  })()
  if (!shared) return run
  const pending = run.finally(() => { if (qbLoginPending === pending) qbLoginPending = null })
  qbLoginPending = pending
  return pending
}

async function qbFetch(route, init = {}, auth = null) {
  const base = auth?.base || endpoint
  const user = auth ? (auth.user || '') : qbUser
  const pass = auth ? (auth.pass || '') : qbPass
  const shared = !auth || (base === endpoint && user === qbUser && pass === qbPass)
  const timeoutMs = init.timeoutMs || 4000
  const send = (cookie) => {
    const headers = new Headers(init.headers || undefined)
    if (cookie) headers.set('Cookie', cookie)
    const body = typeof init.body === 'function' ? init.body() : init.body
    return fetch(base + '/api/v2/' + route, {
      method: init.method || 'GET',
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'error'
    })
  }
  const initialCookie = shared ? qbCookie : ''
  let res = await send(initialCookie)
  if (res.status === 403 && user) {
    await res.body?.cancel().catch(() => {})
    if (shared && qbCookie === initialCookie) qbCookie = ''
    const sid = await qbLogin(base, user, pass, shared).catch(() => '')
    if (sid) res = await send(sid)
  }
  return res
}

async function qb(route) {
  const r = await qbFetch(route)
  if (!r.ok) throw Error('qB '+r.status)
  return r.json()
}

let retryAt=0, retryDelay=2000, reading=null, lastHistoryAttempt=0
const HISTORY_COOLDOWN_MS = 4000
const database=()=>path.join(path.dirname(player),'Cache','dandanplay.litedb')
function readHistory(force){
  if(reading)return reading
  const source=player
  const pending=loadHistory(force).catch(()=>{
    if(source===player){
      retryAt=Date.now()+retryDelay
      retryDelay=Math.min(15000,retryDelay*2)
    }
    return false
  }).finally(()=>{if(reading===pending)reading=null})
  reading=pending
  return pending
}
async function changedHistory(){
  if(!allowed.size||reading||Date.now()<retryAt)return
  if(Date.now()-lastHistoryAttempt<HISTORY_COOLDOWN_MS)return
  const stamp=fs.statSync(database(),{throwIfNoEntry:false})?.mtimeMs
  if(!stamp||stamp===lastRead)return
  lastHistoryAttempt=Date.now()
  if(!await readHistory(false))return
  return Array.from(allowed,file=>[file,history.get(key(file))]).filter(pair=>pair[1])
}
async function loadHistory(force) {
  if(!force&&Date.now()<retryAt)return false
  const db=database()
  const stamp=fs.statSync(db).mtimeMs
  if (!force && stamp === lastRead) return true
  const source=player,folder=root
  fs.closeSync(fs.openSync(db,"r"))
  lastHistoryAttempt=Date.now()
  const command = fs.readFileSync(path.join(__dirname,'history.ps1'),'utf8').replace(/^\uFEFF/,'')
  const {stdout} = await require('util').promisify(execFile)(
    path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:10000,maxBuffer:8388608,env:{...process.env,TODO_LIBRARY_ROOT:root,TODO_PLAYER_DIR:path.dirname(player)}})
  const records = new Map()
  for (const item of JSON.parse(stdout)) {
    const id = key(item.file)
    if (!records.has(id) || records.get(id).time < item.time) records.set(id,item)
  }
  if(source!==player||folder!==root)return false
  history = records
  lastRead = stamp;retryAt=0;retryDelay=2000;return true
}

function safeFile(file) {
  const real = fs.realpathSync.native(file)
  return key(real)===key(file) && key(real).startsWith(key(root).replace(/[\\/]+$/,'')+path.sep) && video.test(real) && fs.statSync(real).isFile()
}
const {feedsFrom}=require('./feeds')
let feeds=null, feedTime=0
async function readFeeds(force){
  if(!force && Date.now()-feedTime<120000)return
  try{feeds=feedsFrom(await qb('rss/items?withData=true'));feedTime=Date.now()}
  catch{feeds=null;feedTime=0}
}
async function torrents(suffix=''){
  try{
    const rows=await qb('torrents/info'+suffix)
    return rows.filter(j=>j.content_path && key(j.content_path).startsWith(key(root).replace(/[\\/]+$/,'')+path.sep))
  }catch{return null}
}
const unfinished=j=>j.progress<1 || /checking|missingFiles|error|moving/i.test(j.state)
function progress(rows){
  return rows.map(j=>({name:j.name,hash:j.hash.toLowerCase(),...episodes.fileRelease(path.relative(root,j.content_path)),
    percent:Math.floor(j.progress*100),speed:j.dlspeed>0?Math.max(1,Math.round(j.dlspeed/1024)):0,state:j.state}))
}
async function transfers(){
  const jobs=await torrents('?filter=incomplete')
  return jobs?progress(jobs.filter(unfinished)):null
}
async function walkRoot(dir, incomplete) {
  const rawFiles = [], subs = new Set()
  const rootEntries = await fs.promises.readdir(dir, { withFileTypes: true })
  const queue = [{ dir, entries: rootEntries }]
  const STAT_BATCH = 16, DIR_BATCH = 8
  while (queue.length) {
    const current = queue.shift()
    const videoCandidates = []
    const subDirs = []
    for (const e of current.entries) {
      const file = path.join(current.dir, e.name)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) {
        if (!incomplete.has(key(file))) subDirs.push(file)
        continue
      }
      if (!e.isFile()) continue
      if (subtitle.test(file)) subs.add(key(file).replace(subtitleStrip, ''))
      if (video.test(file)) videoCandidates.push({ file, name: e.name })
    }
    for (let i = 0; i < videoCandidates.length; i += STAT_BATCH) {
      const slice = videoCandidates.slice(i, i + STAT_BATCH)
      const results = await Promise.all(slice.map(async ({ file, name }) => {
        try {
          const stat = await fs.promises.stat(file)
          if (!stat.size) return null
          const id = key(file)
          return {
            id,
            baseKey: id.replace(video, ''),
            dirKey: key(path.dirname(file)),
            item: { file, name, size: stat.size, ...episodes.fileRelease(path.relative(dir,file)), mtime: stat.mtimeMs }
          }
        } catch (err) {
          if (err && (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM')) return null
          return null
        }
      }))
      for (const r of results) if (r) rawFiles.push(r)
    }
    for (let i = 0; i < subDirs.length; i += DIR_BATCH) {
      const slice = subDirs.slice(i, i + DIR_BATCH)
      const dirResults = await Promise.all(slice.map(async (subDir) => {
        try {
          const entries = await fs.promises.readdir(subDir, { withFileTypes: true })
          return { dir: subDir, entries }
        } catch (err) {
          if (err && (err.code === 'ENOENT' || err.code === 'EACCES' || err.code === 'EPERM')) return null
          return null
        }
      }))
      for (const d of dirResults) if (d) queue.push(d)
    }
  }
  return { rawFiles, subs }
}
async function scan(force=false) {
  const [jobs,synced]=await Promise.all([torrents(),readHistory(force),readFeeds(force)])
  const pending=(jobs||[]).filter(unfinished)
  const completed=new Map((jobs||[]).filter(j=>!unfinished(j)).map(j=>[key(j.content_path),j.hash.toLowerCase()]))
  const incomplete=new Set(pending.map(j=>key(j.content_path)))
  const incompleteKey=[...incomplete].sort().join('\n')

  const scanRoot=root
  ensureWatcher()
  const needWalk=force || fsDirty || !cachedRawFiles || !watcher || Date.now()-lastWalkTime>300000 || incompleteKey!==lastIncompleteKey
  let rawFiles=cachedRawFiles, subs=cachedSubs
  if (needWalk) {
    fsDirty=false
    try {
      const walked=await walkRoot(scanRoot, incomplete)
      rawFiles=walked.rawFiles
      subs=walked.subs
      if (scanRoot===root) {
        cachedRawFiles=rawFiles
        cachedSubs=subs
        lastWalkTime=Date.now()
        lastIncompleteKey=incompleteKey
      }
    } catch (err) {
      if (scanRoot===root) {
        fsDirty=true
        cachedRawFiles=null
        cachedSubs=new Set()
      }
      throw err
    }
  }
  const isIncomplete = (id) => {
    if (!incomplete.size) return false
    if (incomplete.has(id)) return true
    for (const inc of incomplete) {
      if (id.startsWith(inc + path.sep)) return true
    }
    return false
  }
  const files = []
  function completedHash(id){
    while(id&&id!==key(scanRoot)){
      if(completed.has(id))return completed.get(id)
      const parent=path.dirname(id)
      if(parent===id)break
      id=parent
    }
  }
  for (const r of rawFiles) {
    if (isIncomplete(r.id)) continue
    files.push({
      ...r.item,
      sub: subs.has(r.baseKey),
      play: history.get(r.id),
      hash: completedHash(r.id)
    })
  }
  allowed = new Set(files.map(f=>f.file))
  return {files,online:!!jobs,synced,feeds,downloads:progress(pending)}
}
function play(file) {
  if (!allowed.has(file)||!safeFile(file)) throw Error('请刷新本地库')
  if (!player || !fs.existsSync(player)) throw Error('未找到播放器，请在「设置 → 下载与播放」中重新选择播放器')
  return new Promise((resolve,reject)=>{
    const child = spawn(player,[file],{detached:true,stdio:'ignore'})
    child.once('error',reject)
    child.once('spawn',()=>{child.unref();resolve(true)})
  })
}
function reveal(file){
  if(!allowed.has(file)||!safeFile(file))throw Error('文件已移动，请刷新本地库')
  require('./runtime').shell.showItemInFolder(file)
}
function configure(value) {
  const next=config.normalize(value);
  const nextLan=!!next.allowLan, nextUser=next.qbUser||'', nextPass=next.qbPass||'';
  if(next.root===root && next.player===player && next.qb===endpoint
      && nextLan===allowLan && nextUser===qbUser && nextPass===qbPass)return false;
  const rootChanged=next.root!==root;
  const authChanged=next.qb!==endpoint || nextUser!==qbUser || nextPass!==qbPass;
  ({root,player,qb:endpoint}=next);
  allowLan=nextLan; qbUser=nextUser; qbPass=nextPass;
  if(rootChanged){
    closeWatcher();
    fsDirty=true; cachedRawFiles=null; cachedSubs=new Set(); lastWalkTime=0; lastIncompleteKey='';
  }
  if(authChanged){
    qbCookie=''; qbLoginPending=null;
  }
  allowed.clear();history.clear();reading=null;retryDelay=2000;lastRead=0;retryAt=0;lastHistoryAttempt=0;feeds=null;feedTime=0;
  return true;
}
async function status(value, ping=true) {
  const next=config.normalize(value);
  const is=(f,kind)=>{try{return fs.statSync(f)[kind]()}catch{return false}};
  let qB=null;
  if(ping)try{
    const r=await qbFetch('app/version',{timeoutMs:2500},{base:next.qb,user:next.qbUser||'',pass:next.qbPass||''});
    if(r.ok)qB=/^v?\d+\./.test((await r.text()).trim());
    else{await r.body?.cancel().catch(()=>{});qB=false;}
  }catch{qB=false}
  const validPlayer=is(next.player,'isFile')
  const result={config:next,root:is(next.root,'isDirectory'),player:validPlayer,qB,history:null}
  // Never load a DLL from a path being typed into the settings form.
  if(validPlayer&&next.player===player&&next.root===root){
    result.history=await readHistory(true).catch(()=>false)
  }
  return result
}
async function qbPost(route, fields) {
  const r = await qbFetch(route, {
    method: 'POST',
    body: () => new URLSearchParams(fields),
    timeoutMs: 8000
  })
  await r.body?.cancel().catch(() => {})
  return r
}
async function torrentAction(hash, action) {
  if (typeof hash !== 'string' || !/^[a-f0-9]{40}$/.test(hash)) throw Error('无效的任务编号')
  if (action === 'pause') {
    let r = await qbPost('torrents/stop', { hashes: hash })
    if (r.status === 404) r = await qbPost('torrents/pause', { hashes: hash })
    if (!r.ok) throw Error('qB 暂停任务失败（HTTP ' + r.status + '）')
    return { ok: true }
  }
  if (action === 'resume') {
    let r = await qbPost('torrents/start', { hashes: hash })
    if (r.status === 404) r = await qbPost('torrents/resume', { hashes: hash })
    if (!r.ok) throw Error('qB 继续任务失败（HTTP ' + r.status + '）')
    return { ok: true }
  }
  if (action === 'delete' || action === 'deleteWithFiles') {
    const deleteFiles = action === 'deleteWithFiles' ? 'true' : 'false'
    const r = await qbPost('torrents/delete', { hashes: hash, deleteFiles })
    if (!r.ok) throw Error('qB 删除任务失败（HTTP ' + r.status + '）')
    if (action === 'deleteWithFiles') fsDirty = true
    return { ok: true }
  }
  throw Error('不支持的任务操作')
}
module.exports={changedHistory,scan,parse,play,transfers,reveal,configure,status,torrentAction}

const magnetHash=require('../magnet')
const submitting=new Set()
async function queue(){
  const rows=await qb('torrents/info')
  return rows.map(j=>[j.hash.toLowerCase(),!unfinished(j)?'qB 已完成':
    /paused|stopped/i.test(j.state)?'已暂停':/error|missing/i.test(j.state)?'任务异常':
    /checking/i.test(j.state)?'校验中':/stalled/i.test(j.state)?'等待连接':'下载中',Math.floor(j.progress*100)])
}
async function add(magnet){
  const hash=magnetHash(magnet)
  if(!hash)return {error:'磁链无效'}
  if(submitting.has(hash))return {error:'正在添加到 qB，请稍等。'}
  submitting.add(hash)
  try{
    const server=endpoint, user=qbUser, pass=qbPass, saveDir=root
    const check=async()=>server===endpoint&&(await qb('torrents/info?hashes='+hash)).some(j=>j.hash?.toLowerCase()===hash)
    if(await check())return {status:'qB 已有任务'}
    if(server!==endpoint||!fs.existsSync(saveDir))return {error:'番剧目录不可用'}
    // Only pass the verified hash and public tracker parameters to qB.
    const link=new URLSearchParams({xt:'urn:btih:'+hash})
    for(const tr of new URLSearchParams(magnet.slice(8)).getAll('tr')){
      if(/^(https?|udp):\/\/[^\s]+$/i.test(tr))link.append('tr',tr)
    }

    const magnetUrl='magnet:?'+link.toString().replace('urn%3Abtih%3A','urn:btih:')
    const makeForm=()=>{
      const form=new FormData()
      form.set('urls',magnetUrl)
      form.set('savepath',saveDir)
      form.set('autoTMM','false')
      return form
    }
    // Some qB versions report a failure before the new hash appears in the queue.
    const response=await qbFetch('torrents/add',{
      method:'POST',body:makeForm,timeoutMs:8000
    },{base:server,user,pass}).catch(()=>null)
    if(response)await response.body?.cancel().catch(()=>{})
    for(const delay of [0,250,500,1000,1500]){
      if(delay)await new Promise(resolve=>setTimeout(resolve,delay))
      if(await check())return {status:'已添加到 qB'}
    }
    if(response?.status===403)return {error:'qB 拒绝了添加请求，请检查 Web UI 权限。'}
    if(response&&!response.ok)return {error:'qB 未添加任务（HTTP '+response.status+'），请检查下载列表。'}
    return {error:'还没在 qB 里找到这个任务，请先查看下载列表。'}
  }catch{return {error:'暂时无法确认是否添加成功，请检查 qB 的连接和下载列表。'}}
  finally{submitting.delete(hash)}
}
module.exports.queue=queue
module.exports.add=add

const subscription=require('./subscription')
const plans=new Map()
let writing=false
module.exports.rss=async function(hash,confirm,hint){
  const server=endpoint,folder=root,user=qbUser,pass=qbPass
  try{
    if(!confirm){
      const plan=await subscription.preview(hash,qb,hint)
      if(plans.size>=20)plans.delete(plans.keys().next().value)
      plans.set(hash,{plan,server,folder})
      return {title:plan.title,group:plan.group,choices:plan.choices,entries:plan.entries,names:plan.names,existing:plan.existing}
    }
    const entry=plans.get(hash)
    if(!entry||entry.server!==server||entry.folder!==folder)throw Error('下载设置已变更，请重新选择订阅。')
    if(writing)throw Error('正在添加其他订阅，请稍后再试。')
    if(typeof confirm.rule!=='string'||(!confirm.draft&&confirm.rule&&!entry.plan.choices.some(c=>c.name===confirm.rule)))throw Error('请选择已有规则。')
    plans.delete(hash)
    writing=true
    try{
      const post=async(route,fields)=>{
        if(endpoint!==server||root!==folder)throw Error('下载设置已变更，请重新确认。')
        const r=await qbFetch(route,{method:'POST',body:()=>new URLSearchParams(fields),timeoutMs:9000},{base:server,user,pass})
        await r.body?.cancel().catch(()=>{})
        if(!r.ok)throw Error('qB 未接受 '+route+' 请求（HTTP '+r.status+'）。')
      }
      return {status:await subscription.subscribe(entry.plan,confirm.rule,qb,post,confirm.draft,confirm.repair===true)}
    }finally{writing=false;feedTime=0}
  }catch(e){return {error:/[一-龥]/.test(e.message)?e.message:confirm?'无法确认订阅结果，请检查 qB 的 RSS 列表。':'未能读取蜜柑订阅，请检查 qB 连接或换一条蜜柑资源。'}}
}
