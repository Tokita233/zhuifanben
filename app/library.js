// Translation aliases only. Episode numbering is never derived from a title.
const aliases = [
  ['顶点武装 VERTEX FORCE','至高之力'],
  ['被流放的超能附魔师讴歌随心所欲的第二人生','Chii Fuyo','被放逐的作弊赋予魔术师享受随心所欲的第二人生'],
  ['愚者之夜','Fool Night'],
  ['赛博朋克 边缘行者2','Cyberpunk Edgerunners S02'],
  ['赛博朋克 边缘行者','Cyberpunk Edgerunners'],
  ['JOJO奇妙冒险 飙马野郎 2nd&3rd STAGE','Steel Ball Run： JoJo no Kimyou na Bouken','STEEL BALL RUN JoJos Bizarre Adventure','飙马野郎 JOJO的奇妙冒险 第一赛段'],
  ['名侦探 光之美少女','Star-Detective_Precure'],
  ['脑洞学生会','學生會也有洞','学生会也有洞','生徒会にも穴はある','Seitokai ni mo Ana wa Aru','Even the Student Council Has Its Holes'],
  ['某暗部的少女共栖','暗部共生少女'],
  ['药屋少女的呢喃','Kusuriya no Hitorigoto'],
  ['冰之城墙','The Ramparts of Ice','Koori no Jouheki'],
  ['FX战士久留美','FX 戰士久留美','FX Senshi Kurumi-chan','FX战士久留美 FX Senshi Kurumi-chan'],
  ['弹珠汽水瓶里的千岁同学','彈珠汽水瓶裡的千歲同學','Chitose Is in the Ramune Bottle'],
  ['乱世千金 倪亚‧利斯顿','Kyouran Reijou Nia Liston','乱世千金倪亚‧利斯顿转生为娇弱千金的弑神武人华丽无双录'],
  ['你好 我是受心上人所托来做恋爱药的魔女','Horemajo']
]
const titles=(()=>{
  const simplify=typeof require==='function'?require('./han'):typeof foldHan==='function'?foldHan:x=>x
  const normalize=value=>simplify(String(value||'').slice(0,4096).normalize('NFKC').toLowerCase()
    .replace(/[āáàâä]/g,'a').replace(/[ēéèêë]/g,'e').replace(/[īíìîï]/g,'i')
    .replace(/[ōóòôö]/g,'o').replace(/[ūúùûü]/g,'u'))
  const clean=value=>normalize(value).replace(/[^\p{L}\p{N}]/gu,'')
  const romans={i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10}
  function numeral(n){
    const raw=String(n||'').trim().toLowerCase()
    if(/^\d+$/.test(raw))return Number(raw)
    if(romans[raw])return romans[raw]
    const cn=raw.replace(/两/g,'二')
    const [a,b]=cn.split('十'),digit=c=>'〇一二三四五六七八九'.indexOf(c)
    const val=b==null?digit(a):(a?digit(a):1)*10+(b?digit(b):0)
    return val>0?val:0
  }
  function parse(value){
    const text=normalize(value)
    const seasons=new Set(),parts=new Set()
    const stripped=text.replace(/第\s*([一二两三四五六七八九十\d]{1,3}|(?:viii|iii|vii|ii|iv|vi|ix|i|v|x)(?=\s*(?:季|期|部|部分|クール)))\s*(部分|クール|季|期|部)|(?<=[\s\p{P}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])([1-9])\s*(季|期|クール)(?![\d])|(?<![a-z'’])(?:part|cour|pt)[ ._-]*(\d{1,2}|(?:iii|ii|iv|i|v)(?=[^a-z0-9]|$))(?!\d)|(?<![a-z'’])(?:season|s)[ ._-]*(\d{1,2}|(?:viii|iii|vii|ii|iv|vi|ix|v|x)(?=[^a-z0-9]|$))(?=e\d|[^a-z0-9]|$)|(\d{1,2})(?:st|nd|rd|th)\s*(season|cour|part)\b/gu,
      (_,cn,unit,bareNum,bareUnit,part,season,ordNum,ordUnit)=>{
        const num=numeral(cn||bareNum||part||season||ordNum)
        if(!num)return ' '
        const split=Boolean(part)||unit==='部分'||unit==='クール'||bareUnit==='クール'||ordUnit==='cour'||ordUnit==='part'
        ;(split?parts:seasons).add(num)
        return ' '
      })
    const season=[...seasons][0]||0,part=[...parts][0]||0
    const base=clean(stripped)
    return {base,season,part,conflict:seasons.size>1||parts.size>1,
      key:base+(season>1?'@s'+season:'')+(part>1?'@p'+part:'')}
  }
  const exactTranslations=new Map(),baseTranslations=new Map()
  for(const row of aliases){
    const isScoped=row.some(n=>{const x=parse(n);return x.season>0||x.part>0})
    for(const name of row){
      const p=parse(name)
      if(isScoped)exactTranslations.set(p.key,row)
      else if(p.base)baseTranslations.set(p.base,row)
    }
  }
  const variants=name=>{
    const p=parse(name)
    return exactTranslations.get(p.key)||baseTranslations.get(p.base)||[]
  }
  const canonical=name=>{
    const p=parse(name)
    const exact=exactTranslations.get(p.key)
    if(exact)return parse(exact[0]).key
    const baseRow=baseTranslations.get(p.base)
    if(baseRow){
      const base=parse(baseRow[0]).base
      return base+(p.season>1?'@s'+p.season:'')+(p.part>1?'@p'+p.part:'')
    }
    return p.key
  }
  function profile(task){
    const m=task.media||{},primary=parse(task.title)
    const names=[task.title,m.jp,...(Array.isArray(m.aliases)?m.aliases:[]),...variants(task.title)]
      .filter(x=>typeof x==='string'&&x.trim())
    const terms=names.map(parse)
    const season=primary.season||terms.find(t=>t.season)?.season||1
    const part=primary.part||terms.find(t=>t.part)?.part||1
    const accepts=p=>!p.conflict&&(!p.season||p.season===season)&&(!p.part||p.part===part)
    return {task,season,part,accepts,terms:new Set(terms.filter(accepts).map(t=>t.base).filter(Boolean))}
  }
  function index(tasks){
    const profiles=tasks.map(profile)
    const byTerm=new Map()
    for(const p of profiles)for(const term of p.terms){
      if(!byTerm.has(term))byTerm.set(term,[])
      byTerm.get(term).push(p)
    }
    function match(series){
      const src=parse(series)
      const scores=new Map(),evidence=new Map()
      let seasonMismatch=false
      const score=(term,weight)=>{
        for(const p of byTerm.get(term)||[]){
          if(!p.accepts(src)){seasonMismatch=true;continue}
          const unmarked=(!src.season&&p.season>1)||(!src.part&&p.part>1)
          if(!evidence.has(p))evidence.set(p,new Set())
          evidence.get(p).add(term)
          const bilingual=evidence.get(p).size>1
          const points=(bilingual?98:weight)-(unmarked?25:0)
          scores.set(p,Math.max(scores.get(p)||0,points))
        }
      }
      score(src.base,100)
      // A translated segment must stand alone, never merely be a prefix of a sequel.
      for(const seg of String(series).split(/[\[\]【】「」《》()（）{}｛｝/|／｜]+|(?<=[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}])\s+(?=[a-z])|(?<=[a-z])\s+(?=[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}])/iu)){
        const term=parse(seg).base
        if(term!==src.base&&term.length>=3)score(term,94)
      }
      const ranked=[...scores].sort((a,b)=>b[1]-a[1])
      const [winner,points=0]=ranked[0]||[]
      const tied=points===ranked[1]?.[1]
      return {task:!tied&&points>=90?winner.task:null,candidate:!tied?winner?.task:null,score:points,
        reason:tied?'同名冲突':points>=90?'标题匹配':points?'季别待确认':seasonMismatch?'季别冲突':'未匹配'}
    }
    return {match,profiles}
  }
  function pick(keyword,list){
    const candidates=(list||[]).map(item=>({item,title:item.title||item.cn||item.name||item.native||item.romaji||item.english,
      media:{aliases:[item.native,item.romaji,item.english,...(item.synonyms||[]),...(item.aliases||[])]}}))
    return index(candidates).match(keyword).task?.item||null
  }
  return {clean,parse,canonical,profile,index,pick,variants}
})()
const {clean,canonical}=titles
function seasonTag(value){return titles.parse(value).season}
function matchTask(series,tasks){return titles.index(tasks).match(series).task}
if(typeof module!=='undefined')module.exports=titles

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
  let engine
  function groupFiles(){
    const tasks=mediaTasks(), pool=new Map()
    engine=episodes.resolver(titles,tasks,bindings)
    byTask=new Map()
    for(const t of tasks) {
      const g={title:t.title,t,eps:new Map(),sources:new Set()}
      byTask.set(t.id,g)
      pool.set(t.id,g)
    }
    for(const f of data.files){
      const decision=engine.resolve(f,feedTasks.get(byHash.get(f.hash)?.uid))
      const t=decision.task,ep=decision.ep||"extra:"+f.file
      f.match=decision.reason;f.shift=decision.offset;f.review=Boolean(decision.review)
      f.candidate=decision.candidate||null;f.suggestedOffset=decision.suggestedOffset||0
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
    return (episodes.canResume(f.play,watchRatio())?100:0)+Math.min(9,(f.version||1)-1)*10+(/chs|jpsc|简/i.test(f.name)?3:f.sub?2:0)
  }
  function playLabel(g,ep,file){
    const label=episodeLabel(g,ep)
    if(!episodes.canResume(file.play,watchRatio()))return '▶ 播放'+label
    return '<span class="play-symbol">▶ </span>继续'+label+' <span class="resume-at"><span>· </span>'+episodes.position(file.play)+'</span>'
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
      const pName=playerName()
      action='<button class="btn primary" data-play="'+file.index+'" title="用'+esc(pName)+'播放第 '+ep+' 话">'+playLabel(g,ep,file)+'</button>'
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
    const lookup=episodes.resolver(titles,tasks,bindings)
    feedTasks=new Map();byHash=new Map()
    const seriesByHash=new Map()
    for(const f of data.files){
      if(!f.hash)continue
      if(!seriesByHash.has(f.hash))seriesByHash.set(f.hash,new Set())
      seriesByHash.get(f.hash).add(f.series)
    }

    for(const feed of data.feeds||[]){
      const names=new Set()
      for(const a of feed.articles){
        if(!a.hash)continue
        byHash.set(a.hash,byHash.has(a.hash)?null:feed)
        for(const series of seriesByHash.get(a.hash)||[])names.add(lookup.source(series).task)
      }
      const matches=tasks.filter(t=>names.has(t))
      let t=tasks.find(t=>t.media.feedUid===feed.uid)||(autoRss()?(lookup.match(feed.name).task||(matches.length===1?matches[0]:null)):null)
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
      const article=feed?.articles.find(a=>a.hash===j.hash)
      const release=j.kind==='unknown'&&article?article:j
      const decision=engine.resolve(release,feedTasks.get(feed?.uid))
      const g=byTask.get(decision.task?.id),ep=decision.ep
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
      const known=episodes.hashEpisodes(g.eps)
      for(const a of feed.articles){
        const ep=known.get(a.hash)??engine.resolve(a,g.t).ep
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
    const issues=feedHealth(feed,g,jobs.filter(j=>j.id===g?.t.id),Date.now(),checks,a=>g?engine.resolve(a,g.t).ep:0)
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
      const file=g.eps.get(n)[0]
      const labels=[g.t?'已看 '+done:'未关联','正片 '+g.order.length+' 话']
      if(g.extras.length)labels.push('番外 / 其他 '+g.extras.length)
      const gaps=g.missing.filter(ep=>!jobs.some(j=>j.id===g.t.id&&j.ep===ep))
      const multi=g.order.filter(ep=>g.eps.get(ep).length>1).length
      if(multi)labels.push(multi+' 话有多版本')
      const showMark=g.t?.media.status==='watching'&&Number.isInteger(n)&&n>done&&(!g.t.media.total||n<=g.t.media.total)
      const mark=n>done+1?'标为看到第 '+n+' 话':'标记已看 '+n
      const button=(ep,text)=>{
        const cls=['btn']
        if(n===ep)cls.push('primary')
        else if(g.t&&Number.isInteger(ep)&&ep<=done)cls.push('seen')
        if(ep===g.next&&n!==ep)cls.push('is-next')
        if(Number.isInteger(ep)&&g.eps.get(ep).length>1)cls.push('has-multi')
        return '<button class="'+cls.join(' ')+'" aria-pressed="'+(n===ep)+'" data-ep="'+esc(ep)+'" data-group="'+i+'">'+esc(text)+'</button>'
      }
      const allFiles=[...g.eps.values()].flat()
      const reviewFiles=allFiles.filter(f=>f.review)
      const quickFile=!g.t?reviewFiles.find(f=>f.candidate):null
      return '<article data-library-group="'+i+'"><div class="line"><div><b>'+esc(g.title)+'</b><p>'+labels.join('　')+'</p></div>'+
        '<button class="btn primary" data-play="'+file.index+'">'+playLabel(g,n,file)+'</button>'+
        (showMark?'<button class="btn" data-seen="'+i+'" data-number="'+n+'">'+mark+'</button>':'')+'</div>'+
        (reviewFiles.length?'<div class="review-bar"><span>匹配待确认 · '+esc(reviewFiles[0].match||'请核对关联与集数')+'</span>'+(quickFile?'<button class="btn primary" data-confirm-bind="'+quickFile.index+'" data-target-id="'+esc(quickFile.candidate.id)+'" data-offset="'+(quickFile.suggestedOffset||0)+'">确认关联为「'+esc(quickFile.candidate.title)+'」'+(quickFile.suggestedOffset?'（减 '+quickFile.suggestedOffset+'）':'')+'</button>':'')+'</div>':'')+
        (gaps.length?'<div class="gaps">本地缺集 '+gaps.map(ep=>findButton(g.title,ep,'找第 '+ep+' 话')).join('')+'</div>':'')+
        '<div class="episodes">'+g.order.map(ep=>button(ep,ep+(g.eps.get(ep).length>1?' ·'+g.eps.get(ep).length:''))).join('')+'</div>'+
        (g.extras.length?'<div class="episodes extras"><small>番外 / 其他</small>'+g.extras.map((ep,idx)=>button(ep,g.eps.get(ep)[0].ep||'文件 '+(idx+1))).join('')+'</div>':'')+
        '<section>'+versions(g,n)+'</section>'+
        '<details'+(reviewFiles.length&&!g.t?' open':'')+'><summary>关联番剧和调整集数</summary>'+[...g.sources].map(s=>{
          const f=data.files.find(x=>x.series===s)
          const saved=bindings.get(s)
          const selectedId=saved?saved.id:(g.t?.id||f.candidate?.id||'')
          const offset=saved?.offset??(f.shift||f.suggestedOffset||0)
          return '<div class="bind">'+esc(s)+'<select aria-label="关联追番"><option value="">不关联</option>'+mediaTasks().map(t=>'<option value="'+esc(t.id)+'" '+(t.id===selectedId?'selected':'')+'>'+esc(t.title)+'</option>').join('')+'</select> 文件集数减去 <input type="number" aria-label="集数偏移" value="'+offset+'"><button class="btn" data-bind="'+f.index+'">保存</button></div>'
        }).join('')+'</details></article>'
    }).join('')||'<p>这里没有匹配的番剧。去「全部番剧」看看本地文件。</p>'
  }
  function versions(g,n){
    const list=g.eps.get(n)
    return list.map((f,i)=>{
      const p=f.play,meta=episodes.describe(f.name)
      const info=[f.review?f.match+' · 请核对':f.shift?'原第 '+f.ep+' 话':f.match,f.version>1?'v'+f.version:'',meta.group,meta.lang,meta.quality,episodes.size(f.size),f.sub?'外挂字幕':'',p?episodes.position(p)+'（'+Math.floor(p.ratio*100)+'%）':''].filter(Boolean).join(' · ')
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
      }catch(err){
        const msg=err?.message?.split('Error: ').at(-1)||''
        if(panel.open)hint.textContent=msg&&/[一-龥]/.test(msg)?msg:'播放失败，请刷新并检查'+pName+'路径'
        else toast(msg&&/[一-龥]/.test(msg)?msg:'无法打开视频，请刷新本地库或检查播放器路径')
      }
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
    if(d.confirmBind!=null){
      const f=data.files[d.confirmBind]
      const targetId=d.targetId||''
      const offset=Number(d.offset)||0
      if(!f||!targetId)return
      bindings.set(f.series,{id:targetId,offset})
      localStorage.setItem('localBindings',JSON.stringify([...bindings]));savePrefs()
      focus='';panel.classList.remove('single');linkFeeds();render();paint();hint.textContent='已确认并记住此番剧关联'
      return
    }
    if(d.bind!=null){
      const row=b.parentElement, offset=row.querySelector('input').valueAsNumber
      if(!Number.isInteger(offset)||Math.abs(offset)>9999){hint.textContent='请输入有效整数';return}
      bindings.set(data.files[d.bind].series,{id:row.querySelector('select').value,offset})
      localStorage.setItem('localBindings',JSON.stringify([...bindings]));savePrefs()
      focus='';panel.classList.remove('single');linkFeeds();render();paint();hint.textContent='已保存番剧关联'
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
    advanceProgress()
    render(true)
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
    for(const f of data?.files||[])if(f.hash)localAll.set(f.hash.toLowerCase(),f.series)
    for(const [hash,n] of episodes.hashEpisodes(g?.eps||[]))local.set(hash,n)
    return {g,feeds,local,localAll,allJobs:jobs,libraryReady:!!data&&!scanError,engine,
      jobs:jobs.filter(j=>g?.t?j.id===g.t.id:canonical(j.title)===key)}
  }
  return {alerts,isReady:()=>!!data&&!scanError,isReadyFor:id=>!scanError&&!!byTask.get(id)?.ready,online:()=>!!data?.online&&!scanError,resources,buttons,downloadLine,nextState,rssState,savePrefs,refresh,
    update:()=>{if(data){linkFeeds();groupFiles();resourceSearch.sync()}},
    repaint:()=>{if(panel.open)paint()}
  }
}
