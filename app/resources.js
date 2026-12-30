function createResourceSearch({$,desktop,decide,library,mediaTasks,airedCount,esc,fmtSize,toast,openUrl}){
  const modal=$('resModal'),input=$('resQ'),box=$('resList')
  const fields=['group','lang','quality','ep']
  const labels=['全部字幕组','全部字幕','全部清晰度','全部集数']
  const pending=new Set()
  let state,previous,rssBusy=false
  function reset(target=0,alternatives=false){
    let prefs={}
    try{prefs=JSON.parse(localStorage.getItem('resourceFilters')||'{}')||{}}catch{}
    state={rows:new Map(),queue:new Map(),sources:{},mode:'全部',preferred:new Set(),local:new Map(),localAll:new Map(),active:new Set(),queuedEpisodes:new Set(),completedEpisodes:new Set(),jobsByHash:new Map(),
      pageAg:1,pageMikan:1,moreAg:false,moreMikan:false,lastCountAg:0,more:false,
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
    row.review=false
    row.reviewReason=''
    if(s.local.has(row.hash))return s.local.get(row.hash)
    if(!row.raw||!s.g?.t||!s.engine)return row.raw
    const result=s.engine.resolve(row.release,row.sources.has("RSS")?s.g.t:null)
    row.review=result.task!==s.g.t||Boolean(result.review)
    row.reviewReason=row.review?(result.reason||'需人工核对'):''
    return row.review?0:result.ep
  }
  function merge(s,list,source){
    for(const item of list){
      const hash=magnetHash(item.magnet)
      if(!hash)continue
      const old=s.rows.get(hash)
      const title=String(item.title||'未命名')
      const meta=episodes.describe(title)
      const release=old?.release||episodes.parseRelease(title)
      const row=old||{hash,title,group:meta.group||'未标组',quality:meta.quality||'未知清晰度',lang:meta.lang||'未知字幕',
        release,raw:release.kind==="episode"?release.ep:0,sources:new Set(),magnet:item.magnet}
      row.sources.add(source)
      row.ep=episode(s,row)
      if(item.magnet.length>row.magnet.length)row.magnet=item.magnet
      if(item.size)row.size=item.size
      if(/^https?:\/\//i.test(item.href))row.href=item.href
      if(Number.isInteger(item.bangumiId)&&item.bangumiId>0)row.bangumiId=item.bangumiId
      if(item.bangumiTitle)row.bangumiTitle=item.bangumiTitle
      if(Number.isInteger(item.subtitleGroupId)&&item.subtitleGroupId>0)row.subtitleGroupId=item.subtitleGroupId
      if(item.subtitleGroupName)row.subtitleGroupName=item.subtitleGroupName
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
    const variants=titles.variants(q)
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
    const rawOptions=[
      ...(s.feeds||[]).map(f=>f.name),
      ...(s.series||[]),
      t?.media?.jp,
      ...(Array.isArray(t?.media?.aliases)?t.media.aliases:[]),
      t?.title
    ]
    const options=[],seenOpt=new Set([q.trim().toLowerCase()])
    for(const item of rawOptions){
      if(typeof item!=='string')continue
      const trimmed=item.trim(),low=trimmed.toLowerCase()
      if(!trimmed||seenOpt.has(low))continue
      seenOpt.add(low)
      options.push(trimmed)
      if(options.length>=6)break
    }
    $('resAliases').innerHTML=options.map(n=>'<button class="btn" data-alias="'+esc(n)+'">'+esc(n)+'</button>').join('')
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
  const PAGE_SIZE=100, AUTO_PAGES=3
  async function load(s,source,page=1,auto=true){
    const name=source==='ag'?'Anime Garden':'蜜柑'
    const loadKey=source==='ag'?'loadingAg':'loadingMikan'
    s[loadKey]=true
    if(page===1)s.sources[name]='搜索中'
    else s.sources[name]=String([...s.rows.values()].filter(r=>r.sources.has(name)).length)+'（补全中…）'
    if(page>1)render()
    let more=false
    try{
      const result=await desktop.searchResources(s.query,{source,page,pageSize:PAGE_SIZE})
      if(s!==state)return
      const info=result.sources?.[0]
      if(!info?.ok&&info?.error!=='没有搜到结果')throw Error()
      merge(s,result.list,name)
      const count=[...s.rows.values()].filter(r=>r.sources.has(name)).length
      if(source==='ag'){
        more=info.count>=PAGE_SIZE&&count!==(s.lastCountAg||0)
        s.moreAg=more
        s.lastCountAg=count
        s.pageAg=page
      }else{
        more=!!info.hasMore
        s.moreMikan=more
        s.pageMikan=page
      }
      s.more=!!(s.moreAg||s.moreMikan)
      s.sources[name]=String(count)
    }catch{
      if(page===1)s.sources[name]='不可用'
      else{
        const count=[...s.rows.values()].filter(r=>r.sources.has(name)).length
        s.sources[name]=String(count)
        if(source==='ag')s.moreAg=false
        else s.moreMikan=false
        s.more=!!(s.moreAg||s.moreMikan)
      }
    }finally{
      s[loadKey]=false
    }
    if(s!==state)return
    if(auto&&more&&page<AUTO_PAGES){
      render()
      return load(s,source,page+1,true)
    }
    render()
  }
  $('resMore').onclick=()=>{
    const s=state
    if(!s)return
    if(s.moreAg&&!s.loadingAg)load(s,'ag',s.pageAg+1,false)
    if(s.moreMikan&&!s.loadingMikan)load(s,'mikan',s.pageMikan+1,false)
  }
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
  function status(r){return episodes.resourceStatus(state,r)}
  function render(){
    const s=state,all=[...s.rows.values()]
    s.queuedEpisodes=new Set(all.filter(r=>s.jobsByHash.has(r.hash)||pending.has(r.hash)||(s.queue.has(r.hash)&&s.queue.get(r.hash)!=='qB 已完成')).map(r=>r.ep))
    s.completedEpisodes=new Set(all.filter(r=>s.queue.get(r.hash)==='qB 已完成').map(r=>r.ep))
    const rss=$('resRSS')
    const candidates=all.filter(r=>r.sources.has('蜜柑')&&r.raw&&(!s.filters.group||r.group===s.filters.group))
    s.rssTarget=s.filters.group?(candidates.find(c=>c.bangumiId&&c.subtitleGroupId)||candidates[0]||null):null
    rss.hidden=!desktop?.subscribeRSS||!all.some(r=>r.sources.has('蜜柑'))
    rss.disabled=rssBusy||s.connection!=='qB 已连接'
    const rssLabel=rss.querySelector('span')
    if(rssLabel)rssLabel.textContent=rssBusy?'处理中…':'整部订阅 RSS'
    else rss.textContent=rssBusy?'处理中…':'整部订阅 RSS'
    rss.title=s.connection!=='qB 已连接'?'连接 qBittorrent 后可订阅整部 RSS':'订阅整部 RSS，以后更新自动下载'
    $('resMore').hidden=!s.more
    $('resMore').disabled=!!(s.loadingAg||s.loadingMikan)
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
      const label=exact||other||(r.review?'匹配待确认'+(r.reviewReason?' · '+r.reviewReason:''):'')||(missing&&s.g?.t?'待补':r.ep&&r.ep<=s.done?'已看':'')
      const heading=!latest&&last!==r.ep?'<div class="res-heading">'+(r.ep?'第 '+r.ep+' 话':'合集 / 其他')+'</div>':''
      last=r.ep
      const meta=[r.release.version>1?'v'+r.release.version:'',latest&&r.ep?'第 '+r.ep+' 话':'',s.preferred.has(r.group)?'常用组':'',r.lang,r.quality,fmtSize(r.size),r.time?new Date(r.time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',year:'numeric',hour12:false}):'',[...r.sources].join(' / ')].filter(Boolean)
      const blocked=pending.has(r.hash)||s.connection!=='qB 已连接'||!s.libraryReady
      const canRssRow=desktop?.subscribeRSS&&r.sources.has('蜜柑')&&r.raw
      const menu='releaseMenu'+index++
      return heading+'<article class="res-row'+(exact?(exact.includes('未关联')?' unlinked':' present'):r.review?' review':'')+'" data-hash="'+r.hash+'"><div><div class="t">'+esc(r.title)+'</div><div class="m">'+(label?'<b>'+esc(label)+'</b>':'')+esc(meta.join(' · '))+'</div></div><div class="a">'+
        (exact?'':'<button class="btn primary" data-op="add" '+(blocked?'disabled':'')+'>'+(pending.has(r.hash)?'正在添加…':other?'下载其他版本':'用 qB 下载')+'</button>')+
        '<button class="btn ghost" aria-label="更多资源操作" style="anchor-name:--'+menu+'" popovertarget="'+menu+'">•••</button>'+
        '<div class="menu" popover id="'+menu+'" style="position-anchor:--'+menu+'">'+
        (canRssRow?'<button data-op="rssRow"'+(rssBusy||s.connection!=='qB 已连接'?' disabled':'')+'>订阅此字幕组 RSS</button>':'')+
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
    const s=state
    el.closest('[popover]')?.hidePopover()
    let r=op==='rss'?s.rssTarget:s.rows.get(el.closest('article')?.dataset.hash)
    if(op==='rss'||op==='rssRow'){
      if(rssBusy)return
      if(s.connection!=='qB 已连接'){toast('连接 qBittorrent 后可订阅整部 RSS');return}
      if(op==='rss'&&!s.filters.group){
        const mikanRows=[...s.rows.values()].filter(x=>x.sources.has('蜜柑')&&x.raw)
        const byGroup=new Map()
        for(const item of mikanRows){
          const prev=byGroup.get(item.group)
          if(!prev||(!prev.bangumiId&&item.bangumiId))byGroup.set(item.group,item)
        }
        const groupEntries=[...byGroup.entries()].sort((a,b)=>Number(s.preferred.has(b[0]))-Number(s.preferred.has(a[0])))
        if(!groupEntries.length){
          toast('当前结果中没有可用的蜜柑单集，无法订阅 RSS。')
          return
        }
        if(groupEntries.length===1){
          r=groupEntries[0][1]
        }else{
          if($('decision').open)return
          const pickWrap=document.createElement('div')
          pickWrap.className='rss-group-picker'
          pickWrap.style.cssText='margin:8px 0 14px'
          const pickSel=document.createElement('select')
          pickSel.className='inp'
          pickSel.style.cssText='width:100%'
          pickSel.setAttribute('aria-label','选择要订阅的字幕组')
          for(const [grp] of groupEntries){
            const cnt=mikanRows.filter(x=>x.group===grp).length
            pickSel.add(new Option(grp+(s.preferred.has(grp)?'（常用组）':'')+' · '+cnt+' 条',grp))
          }
          pickWrap.append(pickSel)
          $('decisionBody').after(pickWrap)
          let picked=''
          try{
            const ans=await decide('选择字幕组','','下一步')
            if(ans==='ok')picked=pickSel.value
          }finally{pickWrap.remove()}
          if(!picked||state!==s)return
          s.filters.group=picked
          box.scrollTop=0
          render()
          r=s.rssTarget||byGroup.get(picked)
        }
      }
      if(!r){
        toast(s.filters.group?'该组没有可用的蜜柑单集，请换一个字幕组。':'请先在上方选择字幕组')
        $('groupFilter').focus()
        return
      }
      const origGroup=s.filters.group
      rssBusy=true
      render()
      try{
        const plan=await desktop.subscribeRSS(r.hash,false,r.bangumiId&&r.subtitleGroupId?{bangumiId:r.bangumiId,subtitleGroupId:r.subtitleGroupId}:null)
        if(state!==s||!s.rows.has(r.hash)||(op==='rss'&&s.filters.group!==origGroup))return
        if(plan.error)return toast(plan.error)
        if($('decision').open)return
        const field=document.createElement('section')
        field.className='rss-editor'
        const entries=plan.entries||[]
        const groupName=plan.group||r.group||''
        const existingNames=new Set((plan.names||[]).map(n=>n.toLowerCase()))
        const shortTitle=(plan.title||'').replace(/[\\/:*?"<>|]/g,'').trim().slice(0,18)||'追番'
        const versionMap=new Map(), versionEntries=new Map()
        for(const a of entries){
          const v=episodes.rssVersion(a.title)
          versionMap.set(v,(versionMap.get(v)||0)+1)
          if(!versionEntries.has(v))versionEntries.set(v,[])
          versionEntries.get(v).push(a)
        }
        const versionList=[...versionMap.entries()]
        const makeRuleName=ver=>{
          const tag=ver.replace(/\s*·\s*/g,'').replace(/分辨率未标明|字幕未标明/g,'').trim()
          const base=(shortTitle+(tag?' · '+tag:'')).slice(0,60)
          if(!existingNames.has(base.toLowerCase()))return base
          for(let i=2;i<99;i++){
            const cand=(base.slice(0,55)+' '+i)
            if(!existingNames.has(cand.toLowerCase()))return cand
          }
          return base
        }
        const versionKeywords=ver=>{
          const rows=versionEntries.get(ver)||[]
          if(rows.length&&typeof episodes.rssKeywords==='function'){
            const kw=episodes.rssKeywords(rows.map(a=>a.title))
            if(kw)return kw
          }
          return ver.split('·').map(x=>x.trim()).filter(x=>x&&x!=='字幕未标明'&&x!=='分辨率未标明'&&x!=='无字幕').join(' ')
        }
        const pickDefaultVersion=()=>{
          if(!versionList.length)return ''
          const lang=s.filters?.lang||''
          const qual=(s.filters?.quality||'').toLowerCase()
          const score=v=>{
            let sc=0
            if(lang==='简中'&&/简/.test(v))sc+=3
            else if(lang==='繁中'&&/繁/.test(v))sc+=3
            else if(lang==='简繁'&&/简.*繁|繁.*简/.test(v))sc+=3
            if(qual&&v.toLowerCase().includes(qual))sc+=2
            return sc
          }
          return [...versionList].sort((a,b)=>score(b[0])-score(a[0]))[0][0]
        }

        const meta=document.createElement('div')
        meta.className='rss-meta'
        meta.textContent=(entries.length?'当前 RSS 共 '+entries.length+' 条单集':'暂时读不到 RSS 单集列表')+(plan.existing?' · 已在 qB 中订阅':'')
        field.append(meta)

        // Mode cards
        let mode=plan.existing?'existing':(versionList.length?'auto':'only')
        if(plan.existing&&!plan.choices.length)mode='only'
        let pickedVersion=pickDefaultVersion()

        const modes=document.createElement('div')
        modes.className='rss-modes'
        const mkMode=(key,title,desc)=>{
          const btn=document.createElement('button')
          btn.type='button'
          btn.className='rss-mode'
          btn.dataset.mode=key
          const strong=document.createElement('strong')
          strong.textContent=title
          const small=document.createElement('span')
          small.textContent=desc
          btn.append(strong,small)
          btn.addEventListener('click',()=>{mode=key;refresh()})
          return btn
        }
        const mAuto=mkMode('auto','订阅并自动下载（推荐）','选好版本后，以后有新集会自动推送到 qB 下载')
        const mOnly=mkMode('only',plan.existing?'保持当前订阅不变':'仅订阅，不自动下载',plan.existing?'不修改 qB 已有下载规则':'只在 qB 里添加订阅源，需要时手动点下载')
        const mExist=plan.choices.length?mkMode('existing','关联已有 qB 规则','复用你在 qB 中创建好的自动下载规则'):null
        modes.append(mAuto,mOnly)
        if(mExist)modes.append(mExist)
        field.append(modes)

        // Auto-download panel: clickable version chips + collapsible advanced inputs
        const autoBox=document.createElement('div')
        autoBox.className='rss-panel'
        const chipsWrap=document.createElement('div')
        chipsWrap.className='rss-chips'
        const chipTitle=document.createElement('div')
        chipTitle.className='rss-panel-label'
        chipTitle.textContent='选择要自动下载的版本：'
        const chipsRow=document.createElement('div')
        chipsRow.className='rss-chip-row'
        const chipButtons=[]
        for(const [ver,cnt] of versionList){
          const chip=document.createElement('button')
          chip.type='button'
          chip.className='rss-chip'
          chip.dataset.ver=ver
          chip.textContent=ver+'（'+cnt+'）'
          chip.addEventListener('click',()=>{
            pickedVersion=ver
            name.value=makeRuleName(ver)
            include.value=versionKeywords(ver)
            exclude.value='合集'
            refresh()
          })
          chipButtons.push(chip)
          chipsRow.append(chip)
        }
        if(versionList.length){
          chipsWrap.append(chipTitle,chipsRow)
          autoBox.append(chipsWrap)
        }

        const adv=document.createElement('details')
        adv.className='rss-adv'
        if(!versionList.length)adv.open=true
        const advSum=document.createElement('summary')
        advSum.textContent='自定义规则名称与关键词'
        const inputs=document.createElement('div')
        inputs.className='rss-inputs'
        inputs.innerHTML='<label>规则名称<input class="inp" maxlength="64" placeholder="例如 简日1080p"></label><label>必须包含<input class="inp" maxlength="160" placeholder="例如 简日 1080p"></label><label>必须不含<input class="inp" maxlength="160" placeholder="例如 合集"></label><small>多个关键词用空格隔开，留空表示不限。</small>'
        const [name,include,exclude]=inputs.querySelectorAll('input')
        if(pickedVersion){
          name.value=makeRuleName(pickedVersion)
          include.value=versionKeywords(pickedVersion)
          exclude.value='合集'
        }else{
          name.value=makeRuleName('')
        }
        adv.append(advSum,inputs)
        autoBox.append(adv)

        const canSkipOld=Number.isInteger(s.done)&&s.done>0&&s.done<9999
        const startEpisode=s.done+1
        const skipOldWrap=document.createElement('label')
        skipOldWrap.className='sw rss-skip-old'
        skipOldWrap.style.cssText='display:flex;align-items:center;gap:7px;margin:10px 0 2px;font-size:12.5px;font-weight:600;color:var(--text);cursor:pointer'
        const skipOldChk=document.createElement('input')
        skipOldChk.type='checkbox'
        skipOldChk.checked=canSkipOld
        skipOldChk.style.cssText='display:inline-block;width:15px;height:15px;margin:0;flex:none;accent-color:var(--brand)'
        const skipOldTxt=document.createElement('span')
        skipOldTxt.textContent='只下第 '+startEpisode+' 话及以后（跳过已看）'
        skipOldWrap.append(skipOldChk,skipOldTxt)
        if(canSkipOld)autoBox.append(skipOldWrap)

        field.append(autoBox)

        // Existing rule selector panel
        const existBox=document.createElement('div')
        existBox.className='rss-panel'
        const existLabel=document.createElement('div')
        existLabel.className='rss-panel-label'
        existLabel.textContent='选择要关联的已有规则：'
        const select=document.createElement('select')
        select.className='inp'
        select.style.cssText='width:100%'
        select.setAttribute('aria-label','qB 自动下载规则')
        for(const c of plan.choices){
          const detail=c.regex?'正则规则':[c.include&&'包含 '+c.include,c.exclude&&'排除 '+c.exclude,c.episode].filter(Boolean).join(' · ')
          select.add(new Option(c.name+(c.linked?'（已关联）':'')+(detail?' · '+detail:''),c.name))
        }
        if(plan.choices.length){
          const preferredChoice=plan.choices.find(c=>c.linked)
            ||plan.choices.find(c=>!c.regex&&!c.episode&&entries.some(a=>episodes.rssMatches(a.title,c)))
          if(preferredChoice)select.value=preferredChoice.name
          existBox.append(existLabel,select)
        }
        const repairLabel=document.createElement('label')
        repairLabel.className='rss-skip-old'
        const repair=document.createElement('input')
        repair.type='checkbox'
        repairLabel.append(repair,' 修复旧版「跳过已看」规则，保留原起始话数和关键词。确认后可能立即下载符合条件的已发布单集。')
        select.addEventListener('change',()=>{repair.checked=false;refresh()})
        existBox.append(repairLabel)
        field.append(existBox)

        // Live preview card
        const preview=document.createElement('section')
        preview.className='rss-preview'
        preview.setAttribute('aria-live','polite')
        field.append(preview)

        const mkBadge=(text,cls)=>{
          const el=document.createElement('span')
          el.className='rss-badge '+cls
          el.textContent=text
          return el
        }
        const mkVerTags=(rows,cls)=>{
          const wrap=document.createElement('div')
          wrap.className='rss-ver-tags'
          const uniq=[...new Set(rows.map(a=>episodes.rssVersion(a.title)))]
          for(const v of uniq){
            const t=document.createElement('span')
            t.className='rss-ver-tag '+cls
            t.textContent=v
            wrap.append(t)
          }
          return wrap
        }

        const advanced=x=>x.regex||x.episode||/[?*|\[\]]/.test((x.include||'')+(x.exclude||''))
        const refresh=()=>{
          mAuto.classList.toggle('active',mode==='auto')
          mOnly.classList.toggle('active',mode==='only')
          if(mExist)mExist.classList.toggle('active',mode==='existing')
          for(const b of chipButtons)b.classList.toggle('active',b.dataset.ver===pickedVersion)

          autoBox.hidden=mode!=='auto'
          existBox.hidden=mode!=='existing'

          const okBtn=$('decisionOK')
          okBtn.textContent=mode==='auto'?'订阅并自动下载':mode==='existing'?'订阅并关联规则':(plan.existing?'确定':'仅订阅')
          okBtn.classList.toggle('primary',true)

          const skipOldActive=mode==='auto'&&canSkipOld&&skipOldChk.checked
          const c=mode==='auto'?{include:include.value.trim(),exclude:exclude.value.trim()}:mode==='existing'?plan.choices.find(x=>x.name===select.value):null
          const legacy=mode==='existing'&&c?.repairable
          repairLabel.hidden=!legacy
          const episodeFilter=skipOldActive?startEpisode+'-':legacy?c.episode:''
          if(legacy)okBtn.textContent='修复旧版规则'
          const invalid=mode==='auto'&&(!name.value.trim()||/[\\/]/.test(name.value)||existingNames.has(name.value.trim().toLowerCase())||/[?*|\[\]]/.test(include.value+exclude.value))
          okBtn.disabled=invalid||(mode==='existing'&&!select.value)||(legacy&&!repair.checked)

          preview.replaceChildren()
          const head=document.createElement('div')
          head.className='rss-preview-head'

          if(invalid){
            head.append(mkBadge(!name.value.trim()?'请填写规则名称':'规则名已存在或关键词含特殊字符','warn'))
            preview.append(head)
            return
          }
          if(mode==='only'){
            head.append(mkBadge('仅添加订阅 · 不自动下载','muted'))
            preview.append(head)
            if(entries.length)preview.append(mkVerTags(entries,'neutral'))
            const tip=document.createElement('div')
            tip.className='rss-preview-note'
            tip.textContent='qB 不会自动下载旧集或新集；之后需要下载时可以手动点单集或再来关联规则。'
            preview.append(tip)
            return
          }
          if(!entries.length){
            head.append(mkBadge('暂时读不到订阅内容，无法预览','muted'))
            preview.append(head)
            return
          }
          if(c&&!legacy&&advanced(c)){
            head.append(mkBadge('高级规则','muted'))
            preview.append(head)
            const tip=document.createElement('div')
            tip.className='rss-preview-note'
            tip.textContent=/^\d+-$/.test(c.episode)?'旧版集数条件可能失效。共用或高级规则请在 qB 核对，或为本番单独新建规则。':'该规则包含正则或集数过滤，请在 qB 的 RSS 下载器中查看匹配结果。'
            preview.append(tip)
            return
          }
          const matches=c&&episodes.rssPreview(c.include||'',c.exclude||'',episodeFilter)
          const matched=matches?entries.filter(a=>matches(a.title)):[]
          const skipped=entries.filter(a=>!matched.includes(a))
          head.append(mkBadge('将会自动下载 '+matched.length+' / '+entries.length+' 条',matched.length?'ok':'warn'))
          preview.append(head)
          if(matched.length){
            const row1=document.createElement('div')
            row1.className='rss-preview-row'
            const l1=document.createElement('span')
            l1.className='rss-preview-lbl'
            l1.textContent='匹配'
            row1.append(l1,mkVerTags(matched,'match'))
            preview.append(row1)
          }
          if(skipped.length){
            const row2=document.createElement('div')
            row2.className='rss-preview-row'
            const l2=document.createElement('span')
            l2.className='rss-preview-lbl'
            l2.textContent='跳过'
            row2.append(l2,mkVerTags(skipped,'skip'))
            preview.append(row2)
          }
          const tip=document.createElement('div')
          if(!matched.length){
            tip.className='rss-preview-note warn'
            tip.textContent=mode==='existing'?'该规则未匹配到当前单集，可换其他规则或新建自动下载规则。':'未匹配到单集，可展开上方关键词手动调整。'
          }else if(episodeFilter){
            tip.className='rss-preview-note ok'
            tip.style.color='var(--ok-t)'
            tip.textContent='按发布标题从第 '+parseInt(episodeFilter,10)+' 话开始，跳过无法识别集数的条目。'
          }else{
            tip.className='rss-preview-note warn'
            tip.textContent='注意：确认后，qB 也会自动下载符合条件的已发布旧集。'
          }
          preview.append(tip)
        }
        field.addEventListener('input',refresh)
        field.addEventListener('change',refresh)
        select.addEventListener('change',refresh)
        $('decisionBody').after(field)
        let ok
        try{
          const pending=decide((plan.existing?'管理订阅':'整部订阅')+' · '+groupName,'《'+plan.title+'》','确认')
          refresh()
          ok=await pending
        }finally{field.remove();$('decisionOK').disabled=false}
        if(ok!=='ok'||state!==s||(plan.existing&&mode==='only'))return
        const episodeFilter=mode==='auto'&&canSkipOld&&skipOldChk.checked?startEpisode+'-':''
        const payload=mode==='auto'?{rule:name.value.trim(),draft:{include:include.value.trim(),exclude:exclude.value.trim(),episodeFilter}}:mode==='existing'?{rule:select.value,repair:repair.checked}:{rule:''}
        const result=await desktop.subscribeRSS(r.hash,payload)
        toast(result.status||result.error)
        library()?.refresh(true)
      }catch{toast('无法确认订阅状态，请检查 qB 的 RSS 列表。')}
      finally{rssBusy=false;if(state)render()}
      return
    }
    if(!r)return
    if(op==='link')return openUrl(r.href)
    if(op==='copy'){
      try{await navigator.clipboard.writeText(r.magnet);toast('磁链已复制')}catch{toast('复制失败，请检查剪贴板')}
      return
    }
    const {other,exact}=status(r)
    if(exact||pending.has(r.hash))return
    if(r.review){
      const why=r.reviewReason?'原因：'+r.reviewReason+'\n':''
      if(await decide('番剧或集数未确认',why+r.title+'\n请核对季别及集数后再下载。','确认下载')!=='ok'||state!==s||status(r).exact||pending.has(r.hash))return
    }
    if(other){
      const ok=await decide('还要下载第 '+r.ep+' 话的其他版本吗？',other+'。原文件和下载任务都会保留。添加前请确认文件名没有重复。\n\n'+r.title,'下载其他版本')
      if(ok!=='ok'||state!==s||status(r).exact||pending.has(r.hash)||!s.libraryReady||s.connection!=='qB 已连接')return
    }
    pending.add(r.hash)
    render()
    try{
      const result=await desktop.addResource(r.magnet)
      if(result.status){
        if(state===s){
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
    const nodes=[...modal.querySelectorAll('button:enabled,input:not(:disabled),select:not(:disabled)')].filter(n=>n.getClientRects().length)
    if(e.target===nodes[e.shiftKey?0:nodes.length-1]){e.preventDefault();nodes[e.shiftKey?nodes.length-1:0].focus()}
  })
  return {open,close,sync}
}
