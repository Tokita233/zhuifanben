// 同一番剧的本地名、追番名与蜜柑订阅名。跨季连号单独换算。
const aliases = [
  ['顶点武装 VERTEX FORCE','至高之力'],
  ['被流放的超能附魔师讴歌随心所欲的第二人生','Chii Fuyo','被放逐的作弊赋予魔术师享受随心所欲的第二人生'],
  ['愚者之夜','Fool Night'],
  ['赛博朋克 边缘行者2','Cyberpunk Edgerunners S02'],
  ['JOJO奇妙冒险 飙马野郎 2nd&3rd STAGE','Steel Ball Run： JoJo no Kimyou na Bouken','STEEL BALL RUN JoJos Bizarre Adventure','飙马野郎 JOJO的奇妙冒险 第一赛段'],
  ['名侦探 光之美少女','Star-Detective_Precure'],
  ['脑洞学生会','學生會也有洞','学生会也有洞','Seitokai ni mo Ana wa Aru'],
  ['某暗部的少女共栖','暗部共生少女'],
  ['药屋少女的呢喃 第3期','Kusuriya no Hitorigoto S3','药屋少女的呢喃 第三季'],
  ['冰之城墙 第2期','The Ramparts of Ice S02','Koori no Jouheki','冰之城墙 第二季'],
  ['FX战士久留美','FX 戰士久留美','FX Senshi Kurumi-chan','FX战士久留美 FX Senshi Kurumi-chan'],
  ['弹珠汽水瓶里的 千岁同学 Part.2','彈珠汽水瓶裡的千歲同學','弹珠汽水瓶里的千岁同学 第2部分'],
  ['乱世千金 倪亚‧利斯顿','Kyouran Reijou Nia Liston S01','乱世千金倪亚‧利斯顿转生为娇弱千金的弑神武人华丽无双录'],
  ['你好 我是受心上人所托来做恋爱药的魔女','Horemajo']
]
const clean = s => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu,'')
const names = new Map(aliases.flatMap(row=>row.map(name=>[clean(name),clean(row[0])])))
const canonical = name => names.get(clean(name)) || clean(name)
const firstSeason = /(?:^|[^a-z0-9])s0?1(?=e\d|[^a-z0-9]|$)|第\s*[1一]\s*[季期部]/ig
function seasonTag(s){
  const n=String(s||'').normalize('NFKC')
  const m=n.match(/(?:^|[^a-z0-9])s0?([1-9])(?=e\d|[^a-z0-9]|$)|第\s*([1-9一二三四五六七八九])\s*[季期部]/i)
  if(!m)return 0
  const v=m[1]||m[2]
  return Number(v)||'一二三四五六七八九'.indexOf(v)+1||0
}
function isMatchTerm(term){
  return term&&term.length>=(/[^\x00-\x7f]/.test(term)?4:8)
}
function taskTerms(t){
  const key=canonical(t.title)
  const row=aliases.find(r=>canonical(r[0])===key)||[]
  const extra=Array.isArray(t.media?.aliases)?t.media.aliases:[]
  const season=seasonTag(t.title)||(row.some(x=>seasonTag(x)===1)&&!row.some(x=>seasonTag(x)>1)?1:0)
  const terms=new Set()
  for(const raw of [t.title,...row,t.media?.jp,...extra]){
    if(!raw||typeof raw!=='string')continue
    const c=clean(raw)
    if(isMatchTerm(c))terms.add(c)
    if(season<=1&&seasonTag(raw)===1){
      const base=clean(String(raw).normalize('NFKC').replace(firstSeason,' '))
      if(isMatchTerm(base))terms.add(base)
    }
  }
  return {season,terms:[...terms]}
}
function matchTask(series,tasks){
  const hay=clean(series)
  if(!hay||!tasks?.length)return null
  const fs=seasonTag(series)
  let best=null,bestScore=0,tie=false
  for(const t of tasks){
    const {season,terms}=taskTerms(t)
    if(fs&&season&&fs!==season)continue
    let score=0
    for(const term of terms){
      if(hay.includes(term)&&term.length>score)score=term.length
    }
    if(!score)continue
    if(score>bestScore){best=t;bestScore=score;tie=false}
    else if(score===bestScore&&best!==t){tie=true}
  }
  return tie?null:best
}
function createLibrary({getSettings,decide,mediaTasks,markThrough,watchOne,esc,toast,render,editing,save,syncFeeds,airedCount,resourceSearch,watchSync,watchRatio,autoRss,getPlayerName=()=>'弹弹play'}) {
  const playerName=()=>String((typeof getPlayerName==='function'?getPlayerName():'')||'弹弹play')
  const open = document.getElementById('localOpen')
  const badge = document.getElementById('localCount')
  function updateLocalCount(count){
    badge.textContent=count?String(count):''
    open.title=count?'本地库 · '+count+' 部待观看':'打开本地库'
    open.setAttribute('aria-label',open.title)
  }
  const panel = document.createElement('dialog')
  panel.id='shelf'
  panel.setAttribute('closedby','any')
  panel.setAttribute('aria-label','本地番剧库')
  panel.innerHTML = '<header><div class="dialog-title"><strong>本地番剧库</strong><span id="connections"></span></div><button class="btn" id="rescan">刷新</button><button class="btn icon ghost" id="shut" aria-label="关闭本地库">✕</button></header>'+
    '<nav><div class="segmented"><button class="chip on">待观看</button><button class="chip">全部番剧</button><button class="chip">订阅与下载</button></div><input class="inp" placeholder="搜索番剧或文件" aria-label="搜索番剧或文件"></nav>'+
    '<main></main><footer><span>点击文件即可播放。</span></footer>'
  document.body.append(panel)
  const main=panel.querySelector('main'), search=panel.querySelector('input'), status=panel.querySelector('#connections')
  const hint=panel.querySelector('footer span')
  const tabs=[...panel.querySelectorAll('nav button')]
  const isPreference=k=>['autoSync','localBindings','historyStart','defaultVersions','resourceFilters','viewFilters'].includes(k)||k.startsWith('seen:')
  const prefs=desktop.libraryPrefs()
  if(prefs){
    for(const k of Object.keys(localStorage)){
      if(isPreference(k)&&!(k in prefs))localStorage.removeItem(k)
    }
    for(const [key,value] of Object.entries(prefs))if(isPreference(key))localStorage.setItem(key,value)
  }
  async function savePrefs(){
    const entries=Object.keys(localStorage).filter(isPreference)
    if(!await desktop.libraryPrefs(Object.fromEntries(entries.map(k=>[k,localStorage.getItem(k)]))))toast('未能备份本地库设置')
  }
  const chosen=new Map(),idleSince=new Map()
  let defaults=new Map()
  try{defaults=new Map(JSON.parse(localStorage.getItem('defaultVersions')||'[]'))}catch{hint.textContent='默认版本设置读取失败'}
  const versionKey=(g,n)=>JSON.stringify([g.t?.id||g.title,n])
  let bindings=new Map()
  try{bindings=new Map(JSON.parse(localStorage.getItem('localBindings')||'[]'))}catch{hint.textContent='关联记录异常，请检查备份'}
  const start=Number(localStorage.getItem('historyStart')||Date.now())
  localStorage.setItem('historyStart',String(start))
  if(!prefs)savePrefs()
  let data, busy=false, tab=0, focus='', groups=[], byTask=new Map()
  function groupFiles(){
    const tasks=mediaTasks(), pool=new Map()
    const match=new Map(tasks.map(t=>[canonical(t.title),t]))
    byTask=new Map()
    for(const t of tasks) {
      const g={title:t.title,t,eps:new Map(),sources:new Set()}
      byTask.set(t.id,g)
      pool.set(t.id,g)
    }
    for(const f of data.files){
      const manual=bindings.get(f.series)
      const t=manual?tasks.find(x=>x.id===manual.id):match.get(canonical(f.series))||feedTasks.get(byHash.get(f.hash)?.uid)||matchTask(f.series,tasks)
      const offset=manual?manual.offset:offsetFor(f.series)
      const ep=Number.isInteger(f.ep)&&f.ep>0&&f.ep>offset&&!f.special?f.ep-offset:'extra:'+f.file
      const id=t?.id||'file:'+f.series
      if(!pool.has(id)) pool.set(id,{title:f.series,eps:new Map(),sources:new Set()})
      const g=pool.get(id)
      g.sources.add(f.series)
      if(!g.eps.has(ep)) g.eps.set(ep,[])
      g.eps.get(ep).push(f)
    }
    groups=[...pool.values()]
    for(const g of groups){
      g.order=[...g.eps.keys()].filter(Number.isInteger).sort((a,b)=>a-b)
      g.extras=[...g.eps.keys()].filter(k=>typeof k==='string')
      for(const [ep,versions] of g.eps){
        const preferred=defaults.get(versionKey(g,ep))
        versions.sort((a,b)=>Number(b.file===preferred)-Number(a.file===preferred)||score(b)-score(a))
      }
      const done=g.t?.media.progress||0
      g.next=g.t?done+1:g.order[0]
      g.ready=g.t?.media.status==='watching'&&g.eps.has(g.next)
      g.missing=[]
      // Only suggest gaps before an actual local episode. No backfilling watched history.
      if(g.t?.media.status==='watching'){
        for(let i=done+1;i<g.order.at(-1)&&g.missing.length<10;i++)if(!g.eps.has(i))g.missing.push(i)
      }
    }
    updateJobs()
    updateLocalCount(groups.filter(g=>g.ready).length)
    groups.sort((a,b)=>Number(!!b.ready)-Number(!!a.ready))
  }
  function score(f){
    return (f.play?.ratio>0 && f.play.ratio<watchRatio()?100:0)+(/v[2-9]\b/i.test(f.name)?10:0)+(/chs|jpsc|简/i.test(f.name)?3:f.sub?2:0)
  }
  function nextState(t){
    const g=byTask.get(t.id), ep=t.media.progress+1
    const file=!scanError&&g?.eps.get(ep)?.[0]
    const job=jobs.find(j=>j.id===t.id&&j.ep===ep)
    const watching=t.media.status==='watching'
    const available=Math.max(airedCount(t),g?.order.at(-1)||0,g?.published||0)
    const paused=watching&&typeof isPausedAirDate==='function'&&typeof todayStr==='function'&&isPausedAirDate(t,todayStr())
    const confirmed=Math.max(g?.order.at(-1)||0,g?.published||0)>=ep
    const pausedWait=paused&&!file&&!job&&!confirmed&&ep>=available
    const missing=watching&&!!data?.online&&!scanError&&!file&&!job&&!pausedWait&&available>=ep
    return {g,ep,file,job,ready:watching&&!!file,missing,paused:pausedWait}
  }
  function buttons(t){
    const {g,ep,file,job,ready,missing,paused}=nextState(t)
    const id=esc(t.id),title=esc(t.title)
    let action=''
    if(ready){
      const resume=file.play?.ratio>0&&file.play.ratio<watchRatio()
      const pName=playerName()
      action='<button class="btn primary" data-play="'+file.index+'" title="用'+esc(pName)+'播放第 '+ep+' 话">▶ '+(resume?'继续 · '+episodes.position(file.play):'播放第 '+ep+' 话')+'</button>'
    }else if(job){
      action='<button class="btn transfer" data-transfers="'+id+'" title="查看第 '+ep+' 话的下载任务">'+esc(job.state)+' '+job.percent+'%</button>'
    }else if(missing&&ep===1&&!g?.eps.size){
      action='<button class="btn primary" data-act="findRes" data-title="'+title+'">找资源</button>'
    }else if(missing){
      action='<button class="btn primary" data-act="findRes" data-title="'+title+'" data-episode="'+ep+'">找第 '+ep+' 话</button>'
    }else if(t.media.status==='watching'&&data&&!scanError&&data.online&&t.media.startDate){
      action='<span class="waiting">'+(t.media.total&&t.media.progress>=t.media.total?'已追平':paused?'停更中':'等待更新')+'</span>'
    }
    if(g?.eps.size) action+='<button class="btn" data-pick="'+id+'" title="本地选集'+(g.order.length?' · '+g.order.length+' 话':'')+'">选集</button>'
    return action
  }
  let scanError=false
  let jobs=[],published='', feedTasks=new Map(), byHash=new Map()
  function linkFeeds(){
    const tasks=mediaTasks()
    const byName=new Map(tasks.map(t=>[canonical(t.title),t]))
    feedTasks=new Map();byHash=new Map()
    const seriesByHash=new Map()
    for(const f of data.files){
      if(!f.hash)continue
      if(!seriesByHash.has(f.hash))seriesByHash.set(f.hash,new Set())
      seriesByHash.get(f.hash).add(f.series)
    }
    const taskNames=tasks.map(t=>canonical(t.title))
    for(const feed of data.feeds||[]){
      const names=new Set([canonical(feed.name)])
      for(const a of feed.articles){
        if(!a.hash)continue
        byHash.set(a.hash,feed)
        for(const series of seriesByHash.get(a.hash)||[])names.add(canonical(series))
      }
      const matches=tasks.filter((t,i)=>names.has(taskNames[i]))
      let t=tasks.find(t=>t.media.feedUid===feed.uid)||(autoRss()?(byName.get(canonical(feed.name))||(matches.length===1?matches[0]:null)):null)
      if(t)feedTasks.set(feed.uid,t)
    }
    if(!editing()&&data.feeds){
      for(const [uid,t] of syncFeeds(data.feeds,feedTasks))feedTasks.set(uid,t)
    }
  }
  const side=document.getElementById('sideDownloads')
  side.onclick=()=>show(2)
  function showDownloads(){
    const pending=jobs.filter(j=>j.percent<100).sort((a,b)=>b.speed-a.speed)
    side.classList.toggle('hidden',!pending.length)
    if(!pending.length)return
    side.innerHTML='<span class="side-title">正在下载<span class="cnt">'+pending.length+' ›</span></span>'+
      pending.slice(0,3).map(j=>{
        const rate=j.speed>=1024?(j.speed/1024).toFixed(1)+' MiB/s':j.speed+' KiB/s'
        const title=esc(j.title)
        return '<span class="dl-item"><strong title="'+title+'">'+title+'</strong>'+
          '<span class="dl-track"><i style="width:'+j.percent+'%"></i></span>'+
          '<span class="dl-info">'+(j.ep>0?'第 '+j.ep+' 话 · ':'')+j.percent+'%<span>'+
          (j.state==='下载中'?rate:esc(j.state))+'</span></span></span>'
      }).join('')+(pending.length>3?'<span class="dl-more">查看全部 '+pending.length+' 个任务</span>':'')
  }
  function updateJobs(){
    jobs=data.downloads.map(j=>{
      const feed=byHash.get(j.hash)
      const manual=bindings.get(j.series)
      const g=manual?byTask.get(manual.id):byTask.get(feedTasks.get(feed?.uid)?.id)||groups.find(x=>x.t&&canonical(x.title)===canonical(j.series))||byTask.get(matchTask(j.series,mediaTasks())?.id)
      const n=j.ep||feed?.articles.find(a=>a.hash===j.hash)?.ep||0
      const hasTaskBinding=!!(g?.t?.id&&[...bindings.values()].some(b=>b?.id===g.t.id))
      const offset=manual?manual.offset:(hasTaskBinding?offsetForTask(feed,g):(offsetFor(j.series)||offsetForTask(feed,g)))
      const ep=Number.isInteger(n)&&n>0?(n>offset?n-offset:n):0
      const state=/error|missing/i.test(j.state)?'异常':/paused|stopped/i.test(j.state)?'暂停':/checking/i.test(j.state)?'校验中':/stalled/i.test(j.state)?'等待连接':/queued/i.test(j.state)?'排队中':'下载中'
      const idle=j.speed===0&&['等待连接','下载中'].includes(state)&&j.percent<100
      const since=idle?(idleSince.get(j.hash)??Date.now()):0
      if(idle)idleSince.set(j.hash,since)
      else idleSince.delete(j.hash)
      const stalled=idle&&Date.now()-since>=15*60000
      return {...j,ep,stalled,id:g?.t.id,title:g?.title||feed?.name||j.series||j.name,state:stalled?'长时间无速度':state}
    })
    for(const hash of idleSince.keys())if(!jobs.some(j=>j.hash===hash))idleSince.delete(hash)
    showDownloads()
    for(const g of groups)g.published=0
    for(const feed of data.feeds||[]){
      const g=byTask.get(feedTasks.get(feed.uid)?.id)
      if(!g||feed.error)continue
      const offset=offsetForTask(feed,g)
      for(const a of feed.articles){
        const ep=a.ep>offset?a.ep-offset:a.ep
        if(ep>0&&(!g.t.media.total||ep<=g.t.media.total))g.published=Math.max(g.published,ep)
      }
    }
    publishSummary()
  }
  function publishSummary(){
    const ready=groups.filter(g=>g.ready&&!scanError&&!g.t.hideInWidget).map(g=>({id:g.t.id,title:g.title,ep:g.next,file:g.eps.get(g.next)[0].file}))
    const summary={online:data.online,issues:subscriptionIssues(),ready,jobs:jobs.filter(j=>!byTask.get(j.id)?.t.hideInWidget)}
    const key=JSON.stringify(summary)
    if(key!==published){desktop.publishLibrary(summary);published=key}
  }
  function offsetFor(series){
    return series==='Koori no Jouheki'?14:series==='彈珠汽水瓶裡的千歲同學'?13:0
  }
  function offsetForTask(feed,g){
    const feedName=feed?.name||''
    const feedKey=feedName?canonical(feedName):''
    if(g?.t?.id){
      const bound=[]
      for(const [series,b] of bindings){
        if(b?.id===g.t.id&&Number.isInteger(b.offset)&&b.offset>=0)bound.push({series,offset:b.offset})
      }
      if(bound.length){
        const exact=feedKey&&bound.find(x=>x.series===feedName||canonical(x.series)===feedKey)
        const positive=bound.find(x=>x.offset>0)
        return (exact&&exact.offset>0?exact:positive||exact||bound[0]).offset
      }
    }
    return offsetFor(feedName)||(feedName.includes('弹珠汽水瓶')?13:0)
  }
  function downloadLine(id){
    const all=jobs.filter(j=>j.id===id&&(byTask.get(id)?.ready||j.ep!==byTask.get(id)?.next))
    if(!all.length)return ''
    const j=all[0]
    return '<span class="transfer" title="'+esc(all.map(j=>j.name).join('\n'))+'">'+esc(j.state)+' '+(j.ep>0?'第 '+j.ep+' 话 · ':'')+j.percent+'%'+(all.length>1?' +'+(all.length-1):'')+'</span>'
  }
  function refreshJobs(){
    updateJobs()
    document.querySelectorAll('.lib-state[data-job]').forEach(el=>{
      el.querySelector('.transfer')?.remove()
      el.insertAdjacentHTML('afterbegin',downloadLine(el.dataset.job))
    })
    document.querySelectorAll('[data-transfers]').forEach(el=>{
      const t=byTask.get(el.dataset.transfers)?.t
      const job=t&&nextState(t).job
      if(job)el.textContent=job.state+' '+job.percent+'%'
    })
    if(panel.open&&tab===2)paint()
    resourceSearch.sync()
  }
  function findButton(title,n,label,other=false,exclude=[]){
    return '<button class="btn find-episode" data-find="'+esc(title)+'" data-number="'+(n||'')+'" data-exclude="'+esc(JSON.stringify(exclude))+'" data-others="'+(other?1:0)+'">'+esc(label)+'</button>'
  }
  function rssState(title){
    if(!data?.online||!data.feeds||scanError)return 'RSS 未确认'
    const key=canonical(title)
    const feed=data.feeds.find(f=>canonical(f.name)===key||canonical(feedTasks.get(f.uid)?.title||'')===key)
    return !feed?'未关联 RSS':feed.error?'RSS 读取异常':'已订阅 RSS'
  }
  function review(feed){
    const g=byTask.get(feedTasks.get(feed.uid)?.id)
    const checks={}
    const issues=feedHealth(feed,g,jobs.filter(j=>j.id===g?.t.id),Date.now(),checks,offsetForTask(feed,g))
    const key=JSON.stringify([feed.uid,feed.name])
    const signature=JSON.stringify([issues,checks.missing])
    const tracked=data.online&&!scanError&&issues.length>0&&(feed.error||g?.t.media.status==='watching')
    const checked=tracked&&getSettings().rssChecked?.[key]===signature
    return {g,checks,issues,key,signature,checked,pending:tracked&&!checked}
  }
  function pendingFeeds(){
    return (data?.feeds||[]).map(feed=>({feed,...review(feed)})).filter(row=>row.pending)
  }
  function subscriptionIssues(){
    if(!data?.online||!data.feeds||scanError)return null
    return pendingFeeds().flatMap(row=>row.issues.map(text=>row.feed.name+' · '+text))
  }
  function alerts(){return pendingFeeds().length}
  let displayed=[]
  function report(){
    const q=search.value.trim().toLowerCase()
    const matches=name=>name.toLowerCase().includes(q)
    const active=jobs.filter(j=>matches(j.title)||matches(j.name)).map(j=>{
      const label=j.title+(j.ep>0?' · 第 '+j.ep+' 话':'')
      const controls=desktop?.torrentAction&&j.hash
        ?'<div class="dl-actions" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">'+
          (j.state==='暂停'
            ?'<button class="btn" data-torrent-act="resume" data-hash="'+esc(j.hash)+'">继续</button>'
            :'<button class="btn" data-torrent-act="pause" data-hash="'+esc(j.hash)+'">暂停</button>')+
          '<button class="btn danger" data-torrent-act="delete" data-hash="'+esc(j.hash)+'" data-name="'+esc(label)+'">移除任务</button>'+
        '</div>'
        :''
      return '<article><b>'+esc(label)+'</b><p>'+esc(j.state)+' · '+j.percent+'% · '+j.speed+' KiB/s</p><progress max="100" value="'+j.percent+'"></progress>'+
        (j.stalled?'<p class="warning">已连续 15 分钟没有下载进度，请在 qB 中检查连接和种子状态。</p>'+findButton(j.title,j.ep,'找其他版本',true):'')+
        controls+'</article>'
    }).join('')
    displayed=[]
    const feeds=(data.feeds||[]).filter(f=>matches(f.name)||matches(feedTasks.get(f.uid)?.title||'')).map(feed=>{
      const row=review(feed)
      const {g,checks,checked,pending}=row
      const issues=data.online?row.issues:['qB 离线 · 暂停检查']
      const index=displayed.push(row)-1
      let buttons=(checks.missing||[]).slice(0,4).map(n=>findButton(g.title,n,'找第 '+n+' 话')).join('')
      if(checks.stopped?.length)buttons+=findButton(g.title,checks.missing[0]||g.next,'找其他字幕组',true,checks.stopped)
      if(checked)buttons='<button class="btn" data-review="'+index+'">已核对 · 撤销</button>'
      if(pending)buttons+='<button class="btn" data-review="'+index+'">标为已核对</button>'
      return '<article><b>'+esc(feed.name)+'</b><p>'+(g?'已关联 · '+esc(g.title)+' · 本地正片 '+g.order.length+' 话':'未关联')+'</p>'+
        issues.map(text=>'<p class="'+(checked?'':'warning')+'">'+esc(text)+'</p>').join('')+buttons+'</article>'
    }).join('')
    const unlinked=mediaTasks().filter(t=>t.media.status==='watching'&&rssState(t.title)==='未关联 RSS'&&matches(t.title))
    return '<h3 class="rss-heading"><span>下载任务 · '+jobs.length+'</span>'+(desktop?.openQbWebUi?'<button class="btn ghost" data-open-qb>打开 qB Web UI ↗</button>':'')+'</h3>'+(active||(data.online?(q?'没有匹配的任务':'没有进行中的下载'):'qB 未连接，无法确认下载状态'))+
      (unlinked.length?'<h3>在追但未关联 RSS</h3><article>'+unlinked.map(t=>findButton(t.title,0,t.title+' · 找资源')).join('')+'</article>':'')+
      '<h3 class="rss-heading">RSS 订阅 · '+(data.feeds?.length??'未连接')+
      (displayed.some(row=>row.pending)?' <button class="btn" data-review="all">'+(q?'标记当前结果为已核对':'全部标为已核对')+'</button>':'')+'</h3>'+feeds
  }
  function episodeLabel(g,n){
    if(Number.isInteger(n))return '第 '+n+' 话'
    const f=g.eps.get(n)?.[0]
    return f?.ep&&!Number.isInteger(f.ep)?'番外 '+f.ep:'番外 / 其他'
  }
  function paint(){
    if(!panel.open||!data)return
    const focused=focus&&byTask.get(focus)
    panel.querySelector('header strong').textContent=focused?'选集 · '+focused.title:'本地番剧库'
    const count=alerts()
    tabs[2].textContent='订阅与下载'+(count?' · '+count:'')
    tabs.forEach((b,i)=>{
      b.classList.toggle('on',i===tab&&!focused)
      b.setAttribute('aria-pressed',String(i===tab&&!focused))
    })
    if(tab===2){main.innerHTML=report();return}
    const q=search.value.trim().toLowerCase()
    main.innerHTML=groups.map((g,i)=>{
      if(focus&&g.t?.id!==focus||!tab&&!g.ready||!g.eps.size)return ''
      if(q&&!g.title.toLowerCase().includes(q)&&![...g.eps.values()].flat().some(f=>f.name.toLowerCase().includes(q)))return ''
      const done=g.t?.media.progress||0, key=g.t?.id||g.title
      const selected=chosen.get(key)
      const n=g.eps.has(selected)?selected:g.eps.has(g.next)?g.next:g.order.at(-1)??g.extras[0]
      const file=g.eps.get(n)[0],label=episodeLabel(g,n)
      const labels=[g.t?'已看 '+done:'未关联','正片 '+g.order.length+' 话']
      if(g.extras.length)labels.push('番外 / 其他 '+g.extras.length)
      const gaps=g.missing.filter(ep=>!jobs.some(j=>j.id===g.t.id&&j.ep===ep))
      const multi=g.order.filter(ep=>g.eps.get(ep).length>1).length
      if(multi)labels.push(multi+' 话有多版本')
      const showMark=g.t?.media.status==='watching'&&Number.isInteger(n)&&n>done&&(!g.t.media.total||n<=g.t.media.total)
      const mark=n>done+1?'标为看到第 '+n+' 话':'标记已看 '+n
      const resume=file.play?.ratio>0&&file.play.ratio<watchRatio()
      const button=(ep,text)=>{
        const cls=['btn']
        if(n===ep)cls.push('primary')
        else if(g.t&&Number.isInteger(ep)&&ep<=done)cls.push('seen')
        if(ep===g.next&&n!==ep)cls.push('is-next')
        if(Number.isInteger(ep)&&g.eps.get(ep).length>1)cls.push('has-multi')
        return '<button class="'+cls.join(' ')+'" aria-pressed="'+(n===ep)+'" data-ep="'+esc(ep)+'" data-group="'+i+'">'+esc(text)+'</button>'
      }
      return '<article data-library-group="'+i+'"><div class="line"><div><b>'+esc(g.title)+'</b><p>'+labels.join('　')+'</p></div>'+
        '<button class="btn primary" data-play="'+file.index+'">▶ '+(resume?'继续':'播放')+label+'</button>'+
        (showMark?'<button class="btn" data-seen="'+i+'" data-number="'+n+'">'+mark+'</button>':'')+'</div>'+
        (gaps.length?'<div class="gaps">本地缺集 '+gaps.map(ep=>findButton(g.title,ep,'找第 '+ep+' 话')).join('')+'</div>':'')+
        '<div class="episodes">'+g.order.map(ep=>button(ep,ep+(g.eps.get(ep).length>1?' ·'+g.eps.get(ep).length:''))).join('')+'</div>'+
        (g.extras.length?'<div class="episodes extras"><small>番外 / 其他</small>'+g.extras.map((ep,idx)=>button(ep,g.eps.get(ep)[0].ep||'文件 '+(idx+1))).join('')+'</div>':'')+
        '<section>'+versions(g,n)+'</section>'+
        '<details><summary>关联番剧和调整集数</summary>'+[...g.sources].map(s=>{
          const f=data.files.find(x=>x.series===s)
          const offset=bindings.get(s)?.offset??offsetFor(s)
          return '<div class="bind">'+esc(s)+'<select aria-label="关联追番"><option value="">不关联</option>'+mediaTasks().map(t=>'<option value="'+esc(t.id)+'" '+(t===g.t?'selected':'')+'>'+esc(t.title)+'</option>').join('')+'</select> 文件集数减去 <input type="number" aria-label="集数偏移" value="'+offset+'"><button class="btn" data-bind="'+f.index+'">保存</button></div>'
        }).join('')+'</details></article>'
    }).join('')||'<p>这里没有匹配的番剧。去「全部番剧」看看本地文件。</p>'
  }
  function versions(g,n){
    const list=g.eps.get(n)
    return list.map((f,i)=>{
      const p=f.play,meta=episodes.describe(f.name)
      const info=[meta.group,meta.lang,meta.quality,episodes.size(f.size),f.sub?'外挂字幕':'',p?episodes.position(p)+'（'+Math.floor(p.ratio*100)+'%）':''].filter(Boolean).join(' · ')
      return '<div class="version"><button data-play="'+f.index+'" class="file" title="'+esc(f.name)+'"><strong>▶ '+esc(info||f.name)+'</strong><span>'+esc(f.name)+'</span></button>'+
        (list.length>1?(i?'<button class="btn" data-default="'+f.index+'" data-number="'+n+'">设为默认</button>':'<small>默认播放</small>'):'')+
        '<button class="btn" data-reveal="'+f.index+'">文件位置</button></div>'
    }).join('')
  }
  function show(i,id=''){
    if(data) groupFiles()
    chosen.clear();tab=i;focus=id;panel.classList.toggle('single',!!id);search.value=''
    if(!panel.open){
      const pName=playerName()
      hint.textContent=/弹弹play|dandanplay/i.test(pName)?'点击文件即可播放，'+pName+' 会记住播放位置。':'点击文件即可用 '+pName+' 播放。'
      panel.showModal()
    }
    paint();main.scrollTop=0
  }
  open.classList.remove('hidden')
  open.onclick=()=>show(groups.some(g=>g.ready)?0:1)
  panel.querySelector('#shut').onclick=()=>panel.close()
  panel.onkeydown=e=>e.stopPropagation()
  panel.addEventListener('close',()=>{
    const toastEl=panel.querySelector('#toast')
    if(toastEl)document.body.append(toastEl)
  })
  tabs.forEach((b,i)=>b.onclick=()=>show(i))
  search.oninput=()=>{focus='';panel.classList.remove('single');paint()}
  panel.querySelector('#rescan').onclick=()=>refresh(true)
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button')
    if(!b||!data)return
    const d=b.dataset
    if(d.review!=null&&main.contains(b)){
      const settings=getSettings()
      const checked={...settings.rssChecked}
      const rows=d.review==='all'?displayed.filter(row=>row.pending):[displayed[Number(d.review)]]
      for(const row of rows){
        if(row.checked)delete checked[row.key]
        else checked[row.key]=row.signature
      }
      settings.rssChecked=checked
      save()
      publishSummary()
      render(true)
      paint()
      return
    }
    if(d.pick)show(1,d.pick)
    if(d.transfers||d.report!=null)show(2)
    if(d.find){
      panel.close()
      resourceSearch.open(d.find,Number(d.number)||0,d.others==='1',JSON.parse(d.exclude))
      return
    }
    if(d.reveal!=null){
      try{await desktop.revealLocal(data.files[d.reveal].file)}
      catch{hint.textContent='无法定位，请刷新本地库'}
    }
    if(d.default!=null){
      const g=groups[b.closest('article').dataset.libraryGroup],n=Number(d.number)
      const file=data.files[d.default]
      if(!g.eps.get(n)?.includes(file))return
      defaults.set(versionKey(g,n),file.file)
      localStorage.setItem('defaultVersions',JSON.stringify([...defaults]))
      savePrefs();render();paint()
      hint.textContent='第 '+n+' 话默认使用此版本，首页和小组件同步生效'
    }
    if(d.openQb!=null&&main.contains(b)){
      if(!desktop?.openQbWebUi)return
      b.disabled=true
      try{
        const res=await desktop.openQbWebUi()
        if(res===false||res?.error)toast(res?.error||'无法打开 qB Web UI')
      }catch(err){
        toast(err?.message?.split('Error: ').at(-1)||'无法打开 qB Web UI')
      }finally{b.disabled=false}
      return
    }
    if(d.torrentAct&&main.contains(b)){
      const hash=d.hash
      let act=d.torrentAct
      if(!hash||!desktop?.torrentAction)return
      if(act==='delete'){
        const name=d.name||'该下载任务'
        const choice=await decide('移除下载任务？',name+'\n\n「仅移除任务」会保留已下载文件；「同时删除文件」将永久删除磁盘上的对应文件。','仅移除任务','同时删除文件')
        if(choice==='ok')act='delete'
        else if(choice==='alt')act='deleteWithFiles'
        else return
      }
      b.disabled=true
      try{
        const res=await desktop.torrentAction(hash,act)
        if(res&&res.error)throw Error(res.error)
        const msg=act==='pause'?'已暂停任务':act==='resume'?'已继续任务':act==='deleteWithFiles'?'已移除任务并删除文件':'已从 qB 移除任务'
        toast(msg)
        if(panel.open)hint.textContent=msg
        await refresh(true)
      }catch(err){
        const msg=err?.message?.split('Error: ').at(-1)||'操作失败，请检查 qB 连接'
        toast(msg)
        if(panel.open)hint.textContent=msg
      }finally{b.disabled=false}
      return
    }
    if(d.play!=null){
      const pName=playerName()
      try{
        const f=data.files[d.play]
        if(!data.online&&await decide('仍然播放？','qB 未连接，暂时无法核对文件是否完整。','继续播放')!=='ok')return
        await desktop.playLocal(f.file)
        if(panel.open)hint.textContent='已发送到'+pName+' · '+f.series
      }catch{if(panel.open)hint.textContent='播放失败，请刷新并检查'+pName+'路径';else toast('无法打开视频，请刷新本地库')}
    }
    if(d.ep!=null){
      const g=groups[d.group],ep=d.ep.startsWith('extra:')?d.ep:Number(d.ep)
      chosen.set(g.t?.id||g.title,ep)
      paint()
      main.querySelector('[data-library-group="'+d.group+'"] .episodes .primary')?.focus({preventScroll:true})
    }
    if(d.seen!=null){
      const g=groups[d.seen]
      const n=Number(d.number)
      if(g.t&&g.eps.has(n)&&await markThrough(g.t.id,n)){
        chosen.delete(g.t.id)
        paint()
      }
    }
    if(d.bind!=null){
      const row=b.parentElement, offset=row.querySelector('input').valueAsNumber
      if(!Number.isInteger(offset)||Math.abs(offset)>9999){hint.textContent='请输入有效整数';return}
      bindings.set(data.files[d.bind].series,{id:row.querySelector('select').value,offset})
      localStorage.setItem('localBindings',JSON.stringify([...bindings]));savePrefs()
      focus='';panel.classList.remove('single');render();paint();hint.textContent='已保存番剧关联'
    }
  })
  function advanceProgress(){
    let advanced=false
    if(watchSync()&&data.synced&&!editing()){
      for(const g of groups.filter(g=>g.ready)){
        const m=g.t.media
        while(m.status==='watching'&&(!m.total||m.progress<m.total)){
          const n=m.progress+1
          const record=g.eps.get(n)?.find(f=>f.play?.ratio>=watchRatio()&&Date.parse(f.play.time)>start)
          if(!record||localStorage.getItem('seen:'+record.file)===record.play.time)break
          localStorage.setItem('seen:'+record.file,record.play.time)
          watchOne(g.t.id,true);advanced=true
        }
      }
    }
    if(advanced){save();savePrefs();groupFiles()}
    return advanced
  }
  let pendingHistory=null
  function applyHistory(){
    if(!pendingHistory||busy||editing()||!data||panel.querySelector('details[open]'))return
    const records=new Map(pendingHistory)
    pendingHistory=null
    if(!watchSync())return
    for(const f of data.files)f.play=records.get(f.file)
    if(data.revisions)delete data.revisions.files
    data.synced=true
    groupFiles()
    if(advanceProgress())render(true)
    if(panel.open)paint()
  }
  desktop.onHistory?.(records=>{pendingHistory=records;applyHistory()})
  desktop.watchHistory?.(watchSync())
  let refreshPending=false
  async function refresh(force=false){
    if(busy){if(force)refreshPending=true;return}
    if(panel.open && panel.querySelector('details[open]')){hint.textContent='请先收起关联设置再刷新';return}
    busy=true;scanned=Date.now();if(!data||force)status.textContent='正在扫描…'
    try{
      const updated=await desktop.library(!!force,force?null:data?.revisions)
      if(panel.open && panel.querySelector('details[open]')){status.textContent='正在修改番剧关联';return}
      const changed=scanError||!data||updated.files!==undefined||data.online!==updated.online
      const rssChanged=updated.feeds!==undefined
      if(updated.files===undefined)updated.files=data.files
      else updated.files.forEach((f,index)=>{f.index=index})
      if(!rssChanged)updated.feeds=data.feeds
      const jobsChanged=!data||JSON.stringify(data.downloads)!==JSON.stringify(updated.downloads)
      const taskChange=jobsChanged&&(!data||updated.downloads.length!==data.downloads.length||updated.downloads.some(j=>!data.downloads.some(x=>x.hash===j.hash&&x.ep===j.ep)))
      data=updated;scanError=false
      status.textContent=data.files.length+' 个视频 · '+(data.online?'qB 已连接':'qB 离线')+' · '+(data.synced?'已读取播放记录':'播放记录暂不可用')

      const linked=mediaTasks().length
      linkFeeds()
      const rebuild=force||changed||rssChanged||taskChange||linked!==mediaTasks().length
      if(rebuild)groupFiles()
      else if(jobsChanged||side.classList.contains('hidden')&&jobs.length)refreshJobs()
      else publishSummary()
      const advanced=advanceProgress()
      if(rebuild||advanced)render(true)
      resourceSearch.sync(true)
      if(rebuild||advanced||!main.children.length)paint()
     }catch(err){
      const firstFailure=!scanError
      scanError=true
      if(firstFailure){
        data=null
        groups=[];byTask.clear();jobs=[];published='';idleSince.clear()
        desktop.publishLibrary({online:false,ready:[],jobs:[]})
        updateLocalCount(0)
        main.innerHTML='<p>暂时无法访问番剧目录。请确认磁盘已连接后点击刷新。</p>'
        render(true)
      }
      side.classList.add('hidden')
      resourceSearch.sync()
      status.textContent='扫描失败，请检查「设置 → 下载与播放」中的番剧目录'
      desktop.librarySettings().then(c=>{if(scanError)status.textContent='扫描失败，请检查 '+c.root}).catch(()=>{})
      console.error(err)}
    finally{
      busy=false
      applyHistory()
      if(refreshPending){refreshPending=false;refresh(true)}
    }
  }
  let scanned=Date.now(), polling=false
  refresh()
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&Date.now()-scanned>=15000&&!busy&&!polling)refresh()
  })
  setInterval(async()=>{
    applyHistory()
    if(busy||polling)return
    if(Date.now()-scanned>=(document.hidden&&!jobs.length?60000:scanError?15000:30000)){scanned=Date.now();await refresh();return}
    if(!data?.online||(!jobs.length&&document.hidden))return
    polling=true
    try{
      const rows=await desktop.transfers()
      if(busy)return
      if(!rows||!data.online||jobs.some(j=>!rows.some(r=>r.hash===j.hash))||rows.some(r=>!jobs.some(j=>r.hash===j.hash))){
        scanned=Date.now();await refresh();return
      }
      const now=Date.now()
      const overdue=jobs.some(j=>!j.stalled&&idleSince.has(j.hash)&&now-idleSince.get(j.hash)>=900000)
      if(overdue||JSON.stringify(rows)!==JSON.stringify(data.downloads)){
        data.downloads=rows
        refreshJobs()
      }
    }catch(err){console.warn(err)}finally{polling=false}
  },5000)
  function resources(title){
    const key=canonical(title)
    const g=groups.find(x=>x.t&&canonical(x.title)===key)||groups.find(x=>[...x.sources].some(n=>canonical(n)===key))||byTask.get(matchTask(title,mediaTasks())?.id)
    const feeds=(data?.feeds||[]).filter(f=>g?.t?feedTasks.get(f.uid)?.id===g.t.id:canonical(f.name)===key)
    const local=new Map(),localAll=new Map()
    for(const f of data?.files||[])if(f.hash)localAll.set(f.hash,f.series)
    for(const [n,versions] of g?.eps||[])for(const f of versions)if(f.hash&&Number.isInteger(n))local.set(f.hash,n)
    return {g,feeds,local,localAll,allJobs:jobs,libraryReady:!!data&&!scanError,offset:series=>bindings.get(series)?.offset??offsetFor(series),
      jobs:jobs.filter(j=>g?.t?j.id===g.t.id:canonical(j.title)===key)}
  }
  return {alerts,isReady:()=>!!data&&!scanError,isReadyFor:id=>!scanError&&!!byTask.get(id)?.ready,online:()=>!!data?.online&&!scanError,resources,buttons,downloadLine,nextState,rssState,savePrefs,refresh,
    update:()=>{if(data){groupFiles();resourceSearch.sync()}},
    repaint:()=>{if(panel.open)paint()}
  }
}
