function createResourceSearch({$,desktop,decide,library,mediaTasks,airedCount,esc,fmtSize,toast,openUrl}){
  const modal=$('resModal'),input=$('resQ'),box=$('resList')
  const fields=['group','lang','quality','ep']
  const labels=['全部字幕组','全部字幕','全部清晰度','全部集数']
  const pending=new Set()
  let state,previous
  function reset(target=0,alternatives=false){
    let prefs={}
    try{prefs=JSON.parse(localStorage.getItem('resourceFilters')||'{}')||{}}catch{}
    state={rows:new Map(),queue:new Map(),sources:{},mode:'全部',preferred:new Set(),local:new Map(),active:new Set(),jobsByHash:new Map(),
      filters:{group:'',ep:target?String(target):'',lang:prefs.lang||'',quality:prefs.quality||''},alternatives}
    box.scrollTop=0
    $('resAliases').replaceChildren()
    $('resSummary').textContent=''
    render()
  }
  function open(title,target=0,alternatives=false,exclude=[]){
    previous=document.activeElement
    modal.classList.remove('hidden')
    input.value=title||''
    input.focus()
    input.select()
    if(title)search(target,alternatives,exclude)
    else reset()
  }
  function close(){
    state=null
    modal.classList.add('hidden')
    previous?.focus()
  }
  function episode(s,row){
    const local=s.local.get(row.hash)
    if(local&&!episodes.pack.test(row.title))return local
    const raw=row.raw
    if(!raw)return 0
    const name=clean(row.title)
    for(const series of s.series||[]){
      const offset=s.offset(series)
      if(offset&&name.includes(clean(series))){
        if(raw>offset)return raw-offset
        if(!/S\d+E|第\s*\d+\s*[季期]/i.test(row.title))return 0
      }
    }
    return raw
  }
  function merge(s,list,source){
    for(const item of list){
      const hash=magnetHash(item.magnet)
      if(!hash)continue
      const old=s.rows.get(hash)
      const title=String(item.title||'未命名')
      const meta=episodes.describe(title)
      const row=old||{hash,title,group:meta.group||'未标组',quality:meta.quality||'未知清晰度',lang:meta.lang||'未知字幕',
        raw:episodes.number(title),sources:new Set(),magnet:item.magnet}
      row.ep=episode(s,row)
      row.sources.add(source)
      if(item.magnet.length>row.magnet.length)row.magnet=item.magnet
      if(item.size)row.size=item.size
      if(/^https?:\/\//i.test(item.href))row.href=item.href
      row.time=item.time||Date.parse(item.createdAt)||row.time||0
      s.rows.set(hash,row)
    }
  }
  function readLibrary(s){
    const q=s.query||''
    Object.assign(s,library()?.resources(q))
    const t=s.g?.t||mediaTasks().find(x=>canonical(x.title)===canonical(q))
    s.done=t?.media.progress||0
    s.aired=t?airedCount(t):0
    const variants=aliases.find(row=>canonical(row[0])===canonical(q))||[]
    s.series=new Set([...(s.g?.sources||[]),...variants])
    s.preferred.clear()
    for(const [n,files] of s.g?.eps||[]){
      if(!Number.isInteger(n))continue
      const group=episodes.describe(files[0].name).group
      if(group)s.preferred.add(group)
    }
    s.active=new Set((s.jobs||[]).map(j=>j.ep))
    s.jobsByHash=new Map((s.allJobs||[]).map(j=>[j.hash,j]))
    for(const r of s.rows.values())r.ep=episode(s,r)
    const count=s.g?.order.length||0
    const summary=[t?'已看 '+s.done+' 话':'',s.aired?'更新至 '+s.aired+' 话':'',count?'本地 '+count+' 话':'',s.feeds?.length?'已订阅 RSS':'']
    $('resSummary').textContent=summary.filter(Boolean).join('  ·  ')
    const options=new Set([...(s.feeds||[]).map(f=>f.name),...s.series])
    options.delete(q)
    $('resAliases').innerHTML=[...options].slice(0,5).map(n=>'<button class="btn" data-alias="'+esc(n)+'">'+esc(n)+'</button>').join('')
    for(const feed of s.feeds||[]){
      const entries=feed.articles.filter(a=>a.title&&a.hash)
      for(const a of entries)if(a.group&&s.local.has(a.hash))s.preferred.add(a.group)
      merge(s,entries.map(a=>({...a,magnet:'magnet:?xt=urn:btih:'+a.hash})),'RSS')
    }
  }
  function sync(check=false){
    const s=state
    if(!s||(!s.query&&!s.rows.size))return
    readLibrary(s)
    if(check&&desktop)checkQueue(s)
    render()
  }
  function search(target=0,alternatives=false,exclude=[]){
    const q=input.value.trim()
    reset(target,alternatives)
    if(!q)return input.focus()
    const s=state
    s.query=q
    s.exclude=exclude
    readLibrary(s)
    if(desktop){
      checkQueue(s)
      load(s,'ag')
      load(s,'mikan')
    }
    render()
  }
  async function load(s,source,page=1){
    const name=source==='ag'?'Anime Garden':'蜜柑'
    s.sources[name]='搜索中'
    if(page>1)render()
    try{
      const result=await desktop.searchResources(s.query,{source,page,pageSize:60})
      if(s!==state)return
      const info=result.sources?.[0]
      if(!info?.ok&&info?.error!=='没有搜到结果')throw Error()
      merge(s,result.list,name)
      const count=[...s.rows.values()].filter(r=>r.sources.has(name)).length
      s.sources[name]=String(count)
      if(source==='ag'){
        s.more=info.count>=60&&count!==(s.lastCount||0)
        s.lastCount=count
        s.page=page
      }
    }catch{s.sources[name]='不可用'}
    if(s===state)render()
  }
  $('resMore').onclick=()=>load(state,'ag',state.page+1)
  async function checkQueue(s){
    const request=s.queueRequest=Symbol()
    if(!s.connection)s.connection='正在检查 qB 下载列表…'
    try{
      const rows=await desktop.resourceQueue()
      if(s!==state)return
      if(request!==s.queueRequest)return
      s.queue=new Map(rows.map(([hash,label,percent])=>[hash,label==='qB 已完成'||percent==null?label:label+' '+percent+'%']))
      s.connection='qB 已连接'
    }catch{if(request===s.queueRequest){s.connection='qB 未连接';s.queue.clear()}}
    if(state===s)render()
  }
  function status(r){
    const s=state
    const job=s.jobsByHash.get(r.hash)
    const exact=s.local.has(r.hash)?'本地已有':job?job.state+' '+job.percent+'%':s.queue.get(r.hash)
    let other=''
    if(r.ep&&s.g?.eps.has(r.ep))other='本地已有其他版本'
    else if(r.ep&&(s.active.has(r.ep)||s.queuedEpisodes.has(r.ep)))other='qB 里已经有这一集的下载任务'
    const limit=Math.max(s.aired,s.g?.published||0,s.g?.order.at(-1)||0)
    const missing=r.ep>s.done&&!other&&!exact&&(!limit||r.ep<=limit)
    return {exact,other,missing}
  }
  function render(){
    const s=state,all=[...s.rows.values()]
    s.queuedEpisodes=new Set(all.filter(r=>s.queue.has(r.hash)||s.jobsByHash.has(r.hash)||pending.has(r.hash)).map(r=>r.ep))
    $('resMore').hidden=!s.more
    $('resMore').disabled=s.sources['Anime Garden']==='搜索中'
    $('resFilters').hidden=!all.length
    box.hidden=!all.length
    $('resCount').textContent=''
    $('resStatus').textContent=[s.connection,desktop&&s.query&&!s.libraryReady?'暂时无法确认本地是否已有这集':'',...Object.entries(s.sources).map(([k,v])=>k+' '+v)].filter(Boolean).join('  ·  ')
    if(!all.length){
      box.replaceChildren()
      if(!s.query)$('resStatus').textContent='输入番名或别名搜索，无需订阅'
      else if(!Object.values(s.sources).includes('搜索中'))$('resStatus').textContent+='　未找到磁链，可换别名或到站点搜索'
      return
    }
    for(const [i,k] of fields.entries()){
      const el=$(k+'Filter')
      const values=new Set(all.map(r=>String(r[k])))
      if(s.filters[k])values.add(s.filters[k])
      const sorted=[...values].sort(k==='ep'?(a,b)=>a-b:undefined)
      const key=JSON.stringify(sorted)
      if(el.dataset.key!==key){
        el.dataset.key=key
        el.replaceChildren(new Option(labels[i],''))
        for(const v of sorted)el.add(new Option(k==='ep'?v!=='0'?'第 '+v+' 话':'合集 / 其他':v,v))
      }
      el.value=s.filters[k]
    }
    const modes={'全部':()=>true,'补缺集':r=>status(r).missing,'未下载':r=>!status(r).exact&&!status(r).other,'最新发布':()=>true}
    if(s.alternatives){
      const key=s.exclude.length?'其他字幕组':'其他版本'
      modes[key]=r=>!status(r).exact&&!s.exclude.includes(r.group)
      if(!s.modeChosen)s.mode=key
    }
    $('resModes').innerHTML='<div class="segmented">'+Object.keys(modes).map(m=>'<button class="btn" data-mode="'+m+'" aria-pressed="'+(m===s.mode)+'">'+m+'</button>').join('')+'</div>'+
      (fields.some(k=>s.filters[k])?'<button class="btn ghost" data-reset="all">清除筛选</button>':'')
    const rows=all.filter(r=>modes[s.mode](r)&&fields.every(k=>!s.filters[k]||String(r[k])===s.filters[k]))
    const rank=r=>Number(s.preferred.has(r.group))*(s.mode.startsWith('其他')?-2:2)+Number(r.sources.has('RSS'))
    const latest=s.mode==='最新发布'
    rows.sort((a,b)=>latest?b.time-a.time:b.ep-a.ep||rank(b)-rank(a)||b.time-a.time)
    $('resCount').textContent=rows.length+' 条'
    let last=-1
    const expanded=box.querySelector(':popover-open')?.closest('article')?.dataset.hash
    let index=0
    const html=rows.map(r=>{
      const {exact,other,missing}=status(r)
      const label=exact||other||(missing&&s.g?.t?'待补':r.ep&&r.ep<=s.done?'已看':'')
      const heading=!latest&&last!==r.ep?'<div class="res-heading">'+(r.ep?'第 '+r.ep+' 话':'合集 / 其他')+'</div>':''
      last=r.ep
      const meta=[latest&&r.ep?'第 '+r.ep+' 话':'',s.preferred.has(r.group)?'常用组':'',r.lang,r.quality,fmtSize(r.size),r.time?new Date(r.time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',year:'numeric',hour12:false}):'',[...r.sources].join(' / ')].filter(Boolean)
      const blocked=pending.has(r.hash)||s.connection!=='qB 已连接'||!s.libraryReady
      const menu='releaseMenu'+index++
      return heading+'<article class="res-row'+(exact?' present':'')+'" data-hash="'+r.hash+'"><div><div class="t">'+esc(r.title)+'</div><div class="m">'+(label?'<b>'+esc(label)+'</b>':'')+esc(meta.join(' · '))+'</div></div><div class="a">'+
        (exact?'':'<button class="btn primary" data-op="add" '+(blocked?'disabled':'')+'>'+(pending.has(r.hash)?'正在添加…':other?'下载其他版本':'用 qB 下载')+'</button>')+
        '<button class="btn ghost" aria-label="更多资源操作" style="anchor-name:--'+menu+'" popovertarget="'+menu+'">•••</button>'+
        '<div class="menu" popover id="'+menu+'" style="position-anchor:--'+menu+'">'+
        (r.href?'<button data-op="link">详情</button>':'')+'<button data-op="copy">复制磁链</button></div></div></article>'
    }).join('')||'<div class="empty">当前筛选下没有匹配的资源。可清除筛选或加载更早的资源。</div>'
    if(s.lastHTML!==html){
      s.lastHTML=html
      box.innerHTML=html
      if(expanded)box.querySelector('[data-hash="'+expanded+'"] [popover]')?.showPopover()
    }
  }
  modal.addEventListener('click',async e=>{
    const el=e.target.closest('button')
    if(!el||!state)return
    const {alias,mode,op}=el.dataset
    if(alias){input.value=alias;search(Number(state.filters.ep),state.alternatives,state.exclude);return}
    if(el.dataset.reset){
      state.filters={ep:'',group:'',lang:'',quality:''}
      state.mode='全部';state.modeChosen=true
      remember()
      render();return
    }
    if(mode){state.modeChosen=true;state.mode=mode;box.scrollTop=0;render();return}
    if(!op)return
    const s=state,r=s.rows.get(el.closest('article').dataset.hash)
    el.closest('[popover]')?.hidePopover()
    if(op==='link')return openUrl(r.href)
    if(op==='copy'){
      try{await navigator.clipboard.writeText(r.magnet);toast('磁链已复制')}catch{toast('复制失败，请检查剪贴板')}
      return
    }
    const {other,exact}=status(r)
    if(exact||pending.has(r.hash))return
    if(other){
      const ok=await decide('还要下载第 '+r.ep+' 话的其他版本吗？',other+'。原文件和下载任务都会保留。添加前请确认文件名没有重复。\n\n'+r.title,'下载其他版本')
      if(ok!=='ok'||state!==s||status(r).exact||pending.has(r.hash)||!s.libraryReady||s.connection!=='qB 已连接')return
    }
    pending.add(r.hash)
    render()
    try{
      const result=await desktop.addResource(r.magnet)
      if(result.status){
        if(state){
          state.queueRequest=null
          state.queue.set(r.hash,result.status)
        }
        library()?.refresh()
      }
      toast(result.status||result.error)
    }catch{toast('无法确认是否添加成功，请先查看 qB 的下载列表。')}
    finally{pending.delete(r.hash);if(state)render()}
  })
  $('resForm').onsubmit=e=>{e.preventDefault();search()}
  input.oninput=()=>reset()
  function remember(){
    const {lang,quality}=state.filters
    try{localStorage.setItem('resourceFilters',JSON.stringify({lang,quality}));library()?.savePrefs()}catch{}
  }
  $('resFilters').onchange=e=>{
    const key=fields.find(k=>k+'Filter'===e.target.id)
    if(!key)return
    state.filters[key]=e.target.value
    if(key==='lang'||key==='quality')remember()
    box.scrollTop=0
    render()
  }
  modal.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&modal.querySelector(':popover-open')){e.stopPropagation();return}
    if(e.key!=='Tab')return
    const nodes=[...modal.querySelectorAll('button:enabled,input,select')].filter(n=>n.getClientRects().length)
    if(e.target===nodes[e.shiftKey?0:nodes.length-1]){e.preventDefault();nodes[e.shiftKey?nodes.length-1:0].focus()}
  })
  function receive(payload){
    if(!payload?.list?.length)return toast('本页没有磁链')
    if(!state)open(payload.query||'')
    else if(payload.query!==input.value.trim()){input.value=payload.query||'';search()}
    merge(state,payload.list,'手动抓取')
    if(!state.connection){readLibrary(state);checkQueue(state)}
    render()
  }
  return {open,close,receive,sync}
}
