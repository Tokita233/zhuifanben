const fs = require('fs')
const episodes=require('../episodes')
const path = require('path')
const { execFile, spawn } = require('child_process')
const config = require('./library-config');
let {root, player, qb: endpoint}=config.defaults
const key = f => path.resolve(f).toLowerCase()
const video = /\.(mkv|mp4|avi|webm|mov|m4v|ts)$/i
let allowed = new Set(), history = new Map(), lastRead = 0

function parse(file) {
  const name = path.parse(file).name.replace(/^(?:【[^】]+】|\[[^\]]+\])\s*/, '')
  if(episodes.special.test(name)){
    const series=name.replace(/[\s.\-_\[【]*(?:OVA|OAD|SP|NCOP|NCED|SPECIAL|PV|番外|特[別别]篇)(?![a-z]).*$/i,'').trim()
    return {series:series||name,ep:0,special:true}
  }
  // In S02E03.021 the second number is an absolute episode, not a fraction.
  const match = /(?:[ .-]+S(\d+)E| +\- +(?:EP)?|\[| 第| (?=\d+【))(\d{1,4}(?:\.\d+)?)(?=_\d+\]|v\d|\]|话|集|【|\s|\.|$)/i.exec(name)
  if (!match) return {series:name, ep:0}
  const title = name.slice(0,match.index).replace(/^\[(.*)\]$/,'$1').replace(/\./g,' ').trim()
  return {series:title+(match[1]?' S'+match[1]:''),ep:match[1]&&/\.\d{3}$/.test(match[2])?parseInt(match[2],10):Number(match[2])}
}

async function qb(route) {
  const r = await fetch(endpoint+'/api/v2/'+route,{signal:AbortSignal.timeout(4000),redirect:'error'})
  if (!r.ok) throw Error('qB '+r.status)
  return r.json()
}

let retryAt=0, retryDelay=2000, reading=null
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
  const stamp=fs.statSync(database(),{throwIfNoEntry:false})?.mtimeMs
  if(!stamp||stamp===lastRead)return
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
  return rows.map(j=>({name:j.name,hash:j.hash.toLowerCase(),...parse(path.basename(j.content_path)),
    percent:Math.floor(j.progress*100),speed:j.dlspeed>0?Math.max(1,Math.round(j.dlspeed/1024)):0,state:j.state}))
}
async function transfers(){
  const jobs=await torrents('?filter=incomplete')
  return jobs?progress(jobs.filter(unfinished)):null
}
async function scan(force=false) {
  const [jobs,synced]=await Promise.all([torrents(),readHistory(force),readFeeds(force)])
  const pending=(jobs||[]).filter(unfinished)
  const completed=new Map((jobs||[]).filter(j=>!unfinished(j)).map(j=>[key(j.content_path),j.hash.toLowerCase()]))


  const files = [], subs = new Set()
  const incomplete=new Set(pending.map(j=>key(j.content_path)))
  function walk(dir) {
    for (const e of fs.readdirSync(dir,{withFileTypes:true})) {
      const file = path.join(dir,e.name)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) { if(!incomplete.has(key(file)))walk(file); continue }
      if (!e.isFile()) continue
      if (/\.(ass|srt|ssa)$/i.test(file)) subs.add(key(file).replace(/(?:\.[a-z&_-]+)?\.(ass|srt|ssa)$/i,''))
      if (!video.test(file)) continue
      const stat = fs.statSync(file,{throwIfNoEntry:false}), id = key(file)
      if(!stat)continue
      if (!stat.size || incomplete.has(id)) continue
      files.push({file,name:e.name,size:stat.size,...parse(file),mtime:stat.mtimeMs,play:history.get(id)})
    }
  }
  walk(root)
  for (const f of files) f.sub = subs.has(key(f.file).replace(video,''))
  allowed = new Set(files.map(f=>f.file))
  for(const f of files)f.hash=completed.get(key(f.file))||completed.get(key(path.dirname(f.file)))
  return {files,online:!!jobs,synced,feeds,downloads:progress(pending)}
}
function play(file) {
  if (!allowed.has(file)||!safeFile(file)) throw Error('请刷新本地库')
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
  if(next.root===root && next.player===player && next.qb===endpoint)return false;
  ({root,player,qb:endpoint}=next);
  allowed.clear();history.clear();reading=null;retryDelay=2000;lastRead=0;retryAt=0;feeds=null;feedTime=0;
  return true;
}
async function status(value, ping=true) {
  const next=config.normalize(value);
  const is=(f,kind)=>{try{return fs.statSync(f)[kind]()}catch{return false}};
  let qB=null;
  if(ping)try{
    const r=await fetch(next.qb+'/api/v2/app/version',{signal:AbortSignal.timeout(2500),redirect:'error'});
    qB=r.ok&&/^v?\d+\./.test((await r.text()).trim());
  }catch{qB=false}
  const validPlayer=is(next.player,'isFile')
  const result={config:next,root:is(next.root,'isDirectory'),player:validPlayer,qB,history:null}
  // Never load a DLL from a path being typed into the settings form.
  if(validPlayer&&next.player===player&&next.root===root){
    result.history=await readHistory(true).catch(()=>false)
  }
  return result
}
module.exports={changedHistory,scan,parse,play,transfers,reveal,configure,status}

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
    const server=endpoint
    const check=async()=>server===endpoint&&(await qb('torrents/info?hashes='+hash)).some(j=>j.hash?.toLowerCase()===hash)
    if(await check())return {status:'qB 已有任务'}
    if(server!==endpoint||!fs.existsSync(root))return {error:'番剧目录不可用'}
    // Only pass the verified hash and public tracker parameters to qB.
    const link=new URLSearchParams({xt:'urn:btih:'+hash})
    for(const tr of new URLSearchParams(magnet.slice(8)).getAll('tr')){
      if(/^(https?|udp):\/\/[^\s]+$/i.test(tr))link.append('tr',tr)
    }

    const form=new FormData()
    form.set('urls','magnet:?'+link.toString().replace('urn%3Abtih%3A','urn:btih:'))
    form.set('savepath',root)
    form.set('autoTMM','false')
    // Some qB versions report a failure before the new hash appears in the queue.
    const response=await fetch(server+'/api/v2/torrents/add',{
      method:'POST',body:form,signal:AbortSignal.timeout(8000),redirect:'error'
    }).catch(()=>null)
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
  const server=endpoint,folder=root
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
        const r=await fetch(server+'/api/v2/'+route,{method:'POST',body:new URLSearchParams(fields),redirect:'error',signal:AbortSignal.timeout(9000)})
        if(!r.ok)throw Error('qB 未接受 '+route+' 请求（HTTP '+r.status+'）。')
      }
      return {status:await subscription.subscribe(entry.plan,confirm.rule,qb,post,confirm.draft)}
    }finally{writing=false;feedTime=0}
  }catch(e){return {error:/[一-龥]/.test(e.message)?e.message:confirm?'无法确认订阅结果，请检查 qB 的 RSS 列表。':'未能读取蜜柑订阅，请检查 qB 连接或换一条蜜柑资源。'}}
}
