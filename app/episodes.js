// Shared release metadata for local files, RSS and the search list.
const episodes=(()=>{
  // Release identity is independent of the selected show and of the user's progress.
  const specialStrong=/(?:^|[^a-z])(?:OVA|OAD|ONA\s+SPECIAL|NCOP|NCED|SPECIALS?|TRAILER|MENU)(?:[ ._-]?\d+)?(?![a-z])|番外|特[別别]篇|映像特典|特典|[剧劇]場版|剧场版|総集編|[总總]集篇|预告|預告/i
  const specialSlot=/[\[【(（]\s*(?:SP|PV|OP|ED|EXTRA|MOVIE)(?:[ ._-]?\d+)?\s*[\]】)）]|(?:^|\s[-–—]\s*|[\s._])(?:SP\s*\d+|PV\s*\d+|(?:SP|PV|OP\d*|ED\d*|MOVIE)(?=\s*(?:[\[【(（]|$)))/i
  const special=new RegExp(specialStrong.source+'|'+specialSlot.source,'i')
  const packWord=/合集|全集|全套|批量|全\s*\d+\s*[集话話]|[全完][季篇]合[集辑]|(?:^|[^a-z])(?:batch|complete)(?![a-z])|S\d+E\d+E\d+/i
  const packSeasonRange=/(?:^|[^\da-z])S(\d{1,2})\s*[-~～〜–—至]\s*S(\d{1,2})(?![\da-z])/ig
  const packBracketRange=/[\[【(（]\s*(?:S\d+E|EP?\.?\s*|第\s*)?(\d{1,4})(?:v\d+)?\s*[-~～〜–—至+&]\s*(?:S\d+E|EP?\.?\s*|第\s*)?(\d{1,4})(?:v\d+)?\s*(?:[话話集]|Fin|END|完)?\s*[\]】)）]/ig
  const packPrefixedRange=/(?:^|[^\da-z])(?:S\d+E|EP?\.?\s*|第\s*)(\d{1,4})(?:v\d+)?\s*[-~～〜–—至+&]\s*(?:S\d+E|EP?\.?\s*|第\s*)?(\d{1,4})(?=(?:v\d+)?(?:\s*[话話集]|[^a-z0-9]|$))/ig
  const packTightRange=/(?<![\da-z-])(\d{1,4})(?:v\d+)?(?:[-–—](?=\d)|[~～〜至+&]\s*|\s+[~～〜至+&]\s*)(\d{1,4})(?=(?:v\d+)?(?:\s*[话話集]|[\]】)）\s._]|$))/ig
  function findPack(name){
    const kw=packWord.exec(name)
    if(kw)return kw
    for(const m of name.matchAll(packSeasonRange)){
      if(Number(m[2])>Number(m[1]))return m
    }
    for(const re of [packBracketRange,packPrefixedRange,packTightRange]){
      for(const m of name.matchAll(re)){
        const a=Number(m[1]),b=Number(m[2])
        if(!(a<1900&&b<1900&&b>a))continue
        // Guard against YYYY-MM-DD dates matching MM-DD.
        if(m.index>=5&&/\d{4}[-./]$/.test(name.slice(m.index-5,m.index)))continue
        return m
      }
    }
    return null
  }
  const pack={test:value=>Boolean(findPack(String(value||'').normalize('NFKC')))}
  const mediaExt=/\.(?:mkv|mp4|avi|webm|mov|m4v|ts|flv|rmvb|wmv|torrent)$/i
  const bracket=/^[【\[]([^】\]]{1,100})[】\]]\s*/
  const technical=/^(?:\d{3,4}[pi]|\d{3,4}x\d{3,4}|[248]K|BD(?:RIP|REMUX)?|WEB(?:-?DL|RIP)?|TVRIP|DVDRIP|HEVC|AVC|AAC|FLAC|CH[ST]|GB|BIG5|[简簡繁]|x26[45]|H\.?26[45]|10bit|8bit)/i
  const edition=/^(?:TV版?|无修版?|無修版?|AT-?X版?|BD(?:Rip)?版?|WEB(?:-?DL|Rip)?版?|未删减版?|未刪減版?|圣光版?|聖光版?|暗牧版?|修正版?|重制版?|重製版?|简中?|簡中?|繁中?|简繁|簡繁|CHS|CHT|BIG5|GB|Uncensored|Censored|正片|主线|主線|1080p|720p|2160p|4K)(?:\s*[&+/]\s*(?:TV版?|无修版?|無修版?|AT-?X版?|BD(?:Rip)?版?|WEB(?:-?DL|Rip)?版?|未删减版?|未刪減版?|简中?|簡中?|繁中?|CHS|CHT|Uncensored|Censored))*$/i
  function bodyOf(text){
    const head=bracket.exec(text)
    if(!head)return text
    const rest=text.slice(head[0].length)
    if(rest&&edition.test(head[1].trim()))return rest
    // [Title][01] has no release group. Keep the title as the source key.
    if(!rest||/^(?:[\[【]\s*(?:第\s*|EP?\.?\s*)?\d+(?:[话話集]|_\d+|\s*\(\d+\))?(?:v\d+)?[】\]]|[-–]\s*\d|第\s*\d|S\d+E\d|EP?\d)/i.test(rest))return text
    return rest.replace(/^[\[【](?:(?:\d{2,4}年)?\d{1,2}月(?:新番|番)?|新番|WEB-?DL|BDRip|TVRip|DVDRip)[】\]]\s*/i,'')
  }
  function seriesOf(prefix){
    return prefix.trim().replace(/[\s._\-–—]+$/,'').replace(/^[\[【]([^\]】]+)[\]】]$/,'$1')
      .replace(/(?:[\s._\-–—]+(?:TV版|无修版?|無修版?|AT-?X版?|未删减版?|未刪減版?|Uncensored|Censored))+$/i,'')
      .replace(/\./g,' ').replace(/\s+/g,' ').trim()
  }
  function revision(text){
    const found=text.match(/(?:\d|[\[【\s._-])v(\d{1,2})(?![a-z0-9])/i)
    return found?Math.max(1,Number(found[1])):/修正[版档檔]?|重[发發]|\brepack\b/i.test(text)?2:1
  }
  function describe(name){
    const group=name.match(/^[【\[]([^】\]]{1,60})[】\]]/)?.[1]?.trim()||''
    const height=name.match(/(?:1920|1280|3840|854)[x×](1080|720|2160|480)/i)?.[1]
    const quality=name.match(/(?:2160|1080|720|480)[pi]|[248]K/i)?.[0].toLowerCase()||(height?height+'p':'')
    const cn=/简|簡|CHS|GB(?:2312)?\b/i.test(name),tw=/繁|CHT|BIG5/i.test(name)
    return {group,quality,lang:cn&&tw?'简繁':cn?'简中':tw?'繁中':''}
  }
  function rssTokens(title){
    const text=String(title||'').normalize('NFKC').replace(/^[【\[][^】\]]+[】\]]/,'')
    const start=text.search(/(?:\[|【| - )\d{1,4}(?:v\d+)?(?:\]|】|\s)/i)
    const tail=text.slice(Math.max(0,start))
    const rawLang=tail.match(/(?:简繁|簡繁|繁简|繁簡|简日|簡日|繁日|简体|簡體|繁体|繁體|简中|簡中|繁中|简英|繁英|(?:CHS|CHT)(?:[&+/ _-]*(?:CHS|CHT|JPN|ENG))*|BIG5|GB(?:2312)?\b|简|簡|繁)(?:中文)?(?:双语|雙語|内封|內封|内嵌|內嵌|外挂|外掛|字幕)*/i)?.[0]||''
    const rawQuality=tail.match(/(?:2160|1440|1080|720|576|480|4320)[pi]|[248]K|(?:1920|1280|3840|854)[x×](?:1080|720|2160|480)/i)?.[0]
      ||text.match(/(?:2160|1440|1080|720|576|480|4320)[pi]|[248]K|(?:1920|1280|3840|854)[x×](?:1080|720|2160|480)/i)?.[0]||''
    const lang=rawLang.replace(/CHS/ig,'简中').replace(/CHT/ig,'繁中').replace(/JPN/ig,'日语').replace(/ENG/ig,'英语').replace(/BIG5/ig,'繁中').replace(/GB(?:2312)?/ig,'简中')
    const quality=describe(text).quality||text.match(/\b(?:1440|4320|576)p\b/i)?.[0]||''
    const label=(lang||(/无字幕|無字幕/i.test(text)?'无字幕':'字幕未标明'))+' · '+(quality||'分辨率未标明')
    return {label,rawLang,rawQuality}
  }
  function rssVersion(title){
    return rssTokens(title).label
  }
  function rssKeywords(titles){
    const list=Array.isArray(titles)?titles.filter(Boolean):[]
    if(!list.length)return ''
    const pickCommon=vals=>{
      const counts=new Map()
      for(const raw of vals){
        const v=String(raw||'').trim()
        if(!v||/[?*|\[\]]/.test(v))continue
        const k=v.toLowerCase()
        const prev=counts.get(k)
        counts.set(k,{v:prev?prev.v:v,n:(prev?prev.n:0)+1})
      }
      let best=null
      for(const item of counts.values()){
        if(!best||item.n>best.n)best=item
      }
      return best?best.v:''
    }
    const parsed=list.map(rssTokens)
    const lang=pickCommon(parsed.map(x=>x.rawLang))
    const qual=pickCommon(parsed.map(x=>x.rawQuality))
    const parts=[]
    if(lang&&list.some(t=>t.toLowerCase().includes(lang.toLowerCase())))parts.push(lang)
    if(qual&&list.some(t=>t.toLowerCase().includes(qual.toLowerCase())))parts.push(qual)
    return parts.join(' ')
  }
  function rssMatches(title,rule){
    const lower=title.toLowerCase()
    const matches=v=>v.toLowerCase().split('|').some(part=>part.trim().split(/\s+/).every(word=>lower.includes(word)))
    return (!rule.include||matches(rule.include))&&(!rule.exclude||!matches(rule.exclude))
  }
  // qB's episodeFilter only understands season-qualified episodes. Compile the
  // numeric interval into a title rule shared by the preview (JS) and qB (PCRE).
  function atLeast(n){
    const digits=String(n), alternatives=[digits]
    for(let i=0;i<digits.length;i++){
      const next=Number(digits[i])+1,rest=digits.length-i-1
      if(next<=9)alternatives.push(digits.slice(0,i)+(next===9?'9':'['+next+'-9]')+'[0-9]'.repeat(rest))
    }
    if(digits.length<4)alternatives.push('[1-9][0-9]{'+digits.length+',3}')
    return '(?:'+alternatives.join('|')+')'
  }
  function rssRule(include,exclude,range){
    if(!range)return {mustContain:include,mustNotContain:exclude,useRegex:false,episodeFilter:''}
    const bounds=typeof range==='string'&&/^(\d{1,4})-(\d{0,4})$/.exec(range)
    if(!bounds||!Number(bounds[1])||(bounds[2]&&Number(bounds[2])<Number(bounds[1])))
      throw Error('请检查起始集数设置。')
    const start=Number(bounds[1]),end=Number(bounds[2])
    // Non-regex qB keywords are literal AND terms, including in the exclusion field.
    const terms=value=>value.trim().split(/\s+/).filter(Boolean)
      .map(word=>'(?=.*'+word.replace(/[.*+?^{}()|[\]\\$]/g,'\\$&')+')').join('')
    const limit=end&&end<9999?'(?!'+atLeast(end+1)+')':''
    const markers=[
      String.raw`S[0-9]{1,2}[ ._-]*EP?[ ._-]*|(?:^|[^a-z0-9])[0-9]{1,2}x`,
      String.raw`(?:^|[^a-z0-9])(?:EP(?:ISODE)?|E|#)[ ._-]*|第\s*|[\[【]\s*|[\s_][-–—]\s*`,
      String.raw`(?<![0-9.])(?=[0-9]{1,4}\s*[话話集])|[ _](?=[0-9]{1,4}(?:v[0-9]+)?\s*(?:[\[【(]|$))`
    ]
    const suffix=String.raw`(?:v[0-9]{1,2})?(?:完|END|FIN)?(?=[话話集\]】\s(\[【_]|$|\.(?![0-9]))`
    const packRange=String.raw`(?:[\[【(（]|第|EP?|\s[-–—]\s*)\s*[0-9]{1,4}\s*[-~～〜–—至+&]\s*[0-9]{1,4}(?![0-9p])`
    const avoid=[special.source,packWord.source,packRange,String.raw`S00?E[0-9]`].join('|')
    const resolutionOrYear=String.raw`(?!(?:480|576|720|1080|1440|19[0-9]{2}|[2-9][0-9]{3})(?![0-9]))`
    const token='(?:'+markers.join('|')+')0{0,3}'+resolutionOrYear
    // Stop at the first episode so an old "S02E05 [17]" cannot pass via its total counter.
    const first='(?:(?!'+token+'[1-9][0-9]{0,3}'+suffix+').)*'
    const episode=first+token+limit+atLeast(start)+suffix
    return {useRegex:true,episodeFilter:'',mustContain:'^'+terms(include)+'(?!.*(?:'+avoid+'))'+episode,
      mustNotContain:exclude?'^'+terms(exclude):''}
  }
  function rssPreview(include,exclude,range){
    if(!range)return title=>rssMatches(title,{include,exclude})
    const rule=rssRule(include,exclude,range)
    const yes=new RegExp(rule.mustContain,'i'),no=rule.mustNotContain&&new RegExp(rule.mustNotContain,'i')
    return title=>yes.test(title)&&(!no||!no.test(title))
  }
  // One parser for local files, search results, RSS articles and transfer names.
  // ep is the number printed on this release, absolute is a second explicit counter.
  function parseRelease(value){
    const text=String(value||'').slice(0,4096).normalize('NFKC').replace(mediaExt,'').trim()
    const name=bodyOf(text)
    const version=revision(name)
    const result=(series,kind,ep=0,absolute=0,explicitSeason=false)=>({series,kind,ep,absolute,version,explicitSeason})
    const range=findPack(name)
    if(range)return result(seriesOf(name.slice(0,range.index))||name,'pack')
    const extra=special.exec(name)
    if(extra)return result(seriesOf(name.slice(0,extra.index))||name,'special')
    // Keep explicit season counters ahead of less specific bracket/dash forms.
    const patterns=[
      /(?:^|[ ._\-【\[])(?:S(\d{1,2})[ ._-]*E(?:P)?[ ._-]*)(\d{1,4}(?:\.\d+(?![a-z\d]))?)/ig,
      /(?:^|[^\da-z])(\d{1,2})x(\d{2})(?!\d)/ig,
      /(?:第\s*|[\[【]\s*(?:EP?\.?\s*)?|[\s_][-–—]\s*(?:EP?\.?\s*)?|(?:^|[^a-z0-9])(?:EP(?:ISODE)?|E|#)[ ._-]*|(?=\d{1,4}\s*[话話集])|\s+(?=\d{1,4}【))()(\d{1,4}(?:\.\d+(?![a-z\d]))?)/ig,
      /(?:^|[ ._])()(\d{1,4}(?:\.\d+(?![a-z\d]))?)(?=(?:v\d+)?(?:\s*(?:完结|完結|完|END|FIN|[\[【(])|$))/ig
    ]
    for(let pi=0;pi<patterns.length;pi++){
      const re=patterns[pi]
      for(const m of name.matchAll(re)){
        const tail=name.slice(m.index+m[0].length)
        if(/^\s*(?:季|期|部分|部|クール)/.test(tail))continue
        if(!/^(?:v\d{1,2})?(?:完|END|FIN)?(?:[话話集\]】\s(\[【._-]|$)/i.test(tail))continue
        const dual=m[1]&&/^(\d+)\.(\d{3,4})$/.exec(m[2])
        const ep=Number(dual?dual[1]:m[2])
        if(ep>=1900||(!m[1]&&[480,576,720,1080,1440].includes(ep)))continue
        const absolute=Number(dual?.[2]||tail.match(/^(?:_|\s*\()(\d{1,4})(?=[\])】\s]|$)/)?.[1]||0)
        let prefix=name.slice(0,m.index)
        if(pi===3&&/(?:part|cour|season|pt|s|第)\s*$/i.test(prefix.trim()))continue
        // Drop trailing technical blocks preceding the episode.
        let prev=''
        while(prev!==prefix){
          prev=prefix
          prefix=prefix.replace(/[\[【]([^\]】]+)[\]】]\s*$/,(block,tag)=>technical.test(tag)?'':block)
        }
        const series=[seriesOf(prefix),m[1]?'S'+m[1].padStart(2,'0'):''].filter(Boolean).join(' ')
        if(m[1]&&Number(m[1])===0)return result(seriesOf(prefix),'special')
        return result(series,Number.isInteger(ep)&&ep>0?'episode':'special',ep,absolute,Boolean(m[1]))
      }
    }
    return result(seriesOf(name),'unknown')
  }
  function number(name){
    const r=parseRelease(name)
    return r.kind==='episode'?r.ep:0
  }
  function fileRelease(file){
    const parts=String(file||'').split(/[\\/]/)
    const r=parseRelease(parts.pop())
    // Climb parent folders (skipping edition-only folders, remembering season folder)
    // so both bare filenames and English-named files inside a bilingual torrent folder match cleanly.
    let folder=parts.pop()||'', seasonTag=''
    while(folder&&(edition.test(folder)||/^(?:S(?:eason)?\s*\d+|第.+[季期])$/i.test(folder))){
      if(/^(?:S(?:eason)?\s*\d+|第.+[季期])$/i.test(folder)&&!seasonTag)seasonTag=folder
      folder=parts.pop()||''
    }
    const validFolder=folder&&!/^[a-z]:$/i.test(folder)?folder:''
    const fp=validFolder?parseRelease(validFolder):null
    const folderBase=fp?(fp.series||validFolder):''
    const braceMatch=validFolder?validFolder.match(/\{([^}]{2,240})\}/):null
    const folderAlias=[folderBase,braceMatch?braceMatch[1]:''].filter(Boolean).join(' | ')
    const needSeries=!r.series||/^S\d+$/i.test(r.series)||edition.test(r.series)
    if(needSeries&&validFolder){
      if(edition.test(r.series))r.series=''
      const suffix=r.series||seasonTag
      r.series=[folderBase,suffix&&!folderBase.toLowerCase().includes(suffix.toLowerCase())?suffix:''].filter(Boolean).join(' ')
      if(r.kind==='unknown'&&!r.ep&&fp.kind==='episode'&&fp.ep>0){
        r.kind=fp.kind;r.ep=fp.ep;r.absolute=fp.absolute;r.explicitSeason=fp.explicitSeason
      }
    }else if(folderAlias&&folderAlias.toLowerCase()!==r.series.toLowerCase()){
      r.folderSeries=seasonTag?[folderAlias,seasonTag].join(' '):folderAlias
    }
    return r
  }
  function parseFile(file){
    const {series,ep,kind}=fileRelease(file)
    return kind==='special'&&!ep?{series,ep,special:true}:{series,ep}
  }
  // One resolver per library snapshot. Never use watch progress as a numbering
  // anchor: watching an episode must not renumber all remaining releases.
  function resolver(titles,tasks,bindings=new Map()){
    const index=titles.index(tasks)
    const profiles=new Map(index.profiles.map(p=>[p.task.id,p]))
    const offsets=new Map(),cache=new Map()
    const unique=set=>set?.size===1?[...set][0]:null
    for(const [,binding] of bindings){
      if(!binding?.id||!Number.isInteger(binding.offset))continue
      if(!offsets.has(binding.id))offsets.set(binding.id,new Set())
      offsets.get(binding.id).add(binding.offset)
    }
    function match(series){
      if(!cache.has(series))cache.set(series,index.match(series))
      return cache.get(series)
    }
    function source(series){
      const b=bindings.get(series)
      if(b)return {task:profiles.get(b.id)?.task||null,reason:b.id?'手动关联':'不关联'}
      return match(series)
    }
    function shareTerms(a,b){
      if(!a||!b)return false
      for(const term of a.terms)if(b.terms.has(term))return true
      return false
    }
    function previousCount(p){
      if(!p)return null
      const split=p.part>1,count=split?p.part:p.season
      if(count<2)return null
      let sum=0
      for(let i=1;i<count;i++){
        const prior=index.profiles.filter(q=>q.season===(split?p.season:i)&&q.part===(split?i:1)&&shareTerms(q,p))
        if(prior.length!==1||!(prior[0].task.media.total>0))return null
        sum+=Number(prior[0].task.media.total)
      }
      return sum
    }
    const prior=new Map()
    function offsetFor(task){
      if(!task)return null
      if(offsets.has(task.id))return unique(offsets.get(task.id))
      if(!prior.has(task.id))prior.set(task.id,previousCount(profiles.get(task.id)))
      return prior.get(task.id)
    }
    function resolve(release,context=null){
      const {series,ep,kind,absolute,folderSeries}=release
      const manual=bindings.get(series)
      let result=source(series)
      let meta=titles.parse(series)
      if(!manual&&!result.task&&folderSeries){
        const folderRes=source(folderSeries)
        if(folderRes.task||(folderRes.candidate&&!result.candidate)){
          result=folderRes
          if(!meta.season&&!meta.part)meta=titles.parse(folderSeries)
        }
      }
      const target=profiles.get(context?.id)
      const reject=(reason,candidate=null,suggestedOffset=0)=>({task:null,ep:0,reason,review:true,offset:0,candidate,suggestedOffset})
      if(manual&&!result.task)return reject(result.reason)
      if(target&&!manual&&!target.accepts(meta))return reject('季别冲突',result.task||result.candidate||null)
      let task=result.task
      if(task&&context&&context.id!==task.id){
        const matchedProfile=profiles.get(task.id)
        if(!manual&&!meta.season&&!meta.part&&shareTerms(matchedProfile,target))task=target.task
        else return reject('番剧不符',task)
      }
      if(!task)task=target?.task||null
      if(!task&&result.candidate&&ep>0){
        const guess=result.candidate,shift=offsetFor(guess)
        if(shift>0&&ep>shift&&guess.media.total>0&&ep<=shift+Number(guess.media.total))task=guess
      }
      if(!task){
        const cand=result.candidate||null
        const candShift=cand?(offsetFor(cand)||0):0
        return reject(result.reason,cand,candShift)
      }
      const total=Number(task.media?.total)||0
      const effectiveKind=kind||(release.special?'special':Number.isInteger(ep)&&ep>0?'episode':'unknown')
      if(effectiveKind!=='episode'||!Number.isInteger(ep)||ep<1)
        return {task,ep:0,offset:0,reason:effectiveKind==='pack'?'合集':effectiveKind==='special'?'番外':'未识别集数'}
      const explicit=absolute>ep||Boolean(release.explicitSeason)||meta.season>0&&/S\d+E\d+/i.test(release.name||release.title||'')
      // Unmarked continuous numbering overflowing Season 1/Part 1 automatically
      // routes to the unique matching sequel/part when prior episode totals are known.
      if(!manual&&!explicit&&!meta.season&&!meta.part&&total>0&&ep>total&&(!context||context.id===task.id)){
        const baseProfile=profiles.get(task.id)
        const hits=[]
        for(const q of index.profiles){
          if(q.task.id===task.id||(q.season<=1&&q.part<=1)||!shareTerms(q,baseProfile))continue
          const qShift=offsetFor(q.task),qTotal=Number(q.task.media?.total)||0
          if(qShift>0&&ep>qShift&&(!qTotal||ep<=qShift+qTotal))hits.push({task:q.task,offset:qShift,ep:ep-qShift})
        }
        if(hits.length===1){
          const hit=hits[0]
          if(context&&context.id!==hit.task.id)return reject('番剧不符',hit.task,hit.offset)
          return {task:hit.task,ep:hit.ep,offset:hit.offset,reason:'连续编号'}
        }
      }
      const shift=offsetFor(task)
      let offset=0
      if(Number.isInteger(manual?.offset))offset=manual.offset
      else if(!explicit&&shift!=null&&ep>shift&&(offsets.has(task.id)||total>0&&ep>total))offset=shift
      const n=ep-offset
      if(n<1||total&&n>total)return {task,ep:0,offset:0,review:true,reason:'集数超出本季范围',candidate:task,suggestedOffset:shift||0}
      return {task,ep:n,offset,reason:offset?'连续编号':manual?'手动关联':result.task===task?result.reason:'订阅关联'}
    }
    return {match,source,resolve,offsetFor}
  }
  // A directory torrent can cover several episodes. It proves possession of the
  // release, but cannot identify an individual episode by its hash alone.
  function hashEpisodes(entries){
    const result=new Map()
    for(const [n,files] of entries)for(const {hash} of files){
      if(!hash)continue
      const key=hash.toLowerCase(),ep=Number.isInteger(n)?n:0
      result.set(key,result.has(key)&&result.get(key)!==ep?0:ep)
    }
    return result
  }
  function resourceStatus(s,r){
    const hash=r.hash.toLowerCase()
    const job=s.jobsByHash.get(hash)
    const exact=s.local.has(hash)?'本地已有':s.localAll.has(hash)?(s.g?.t?'本地已有（未关联此番）':'本地已有'):
      job?job.state+' '+job.percent+'%':s.queue.get(hash)
    if(exact)return {exact,other:'',missing:false}
    let other=''
    if(r.ep&&s.g?.eps.has(r.ep))other='本地已有其他版本'
    else if(r.ep&&(s.active.has(r.ep)||s.queuedEpisodes.has(r.ep)))other='qB 里已经有这一集的下载任务'
    else if(r.ep&&s.completedEpisodes.has(r.ep))other='qB 有同集已完成任务'
    const limit=Math.max(s.aired,s.g?.published||0,s.g?.order.at(-1)||0)
    return {exact,other,missing:r.ep>s.done&&!other&&(!limit||r.ep<=limit)}
  }
  function canResume(play,watchedRatio){
    return Number.isFinite(play?.seconds)&&play.seconds>=180&&play.ratio>0&&play.ratio<watchedRatio
  }
  function position(play){
    const n=Math.max(0,Math.floor(play?.seconds||0))
    return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
  }
  function size(bytes){
    if(!bytes)return ''
    return bytes>=1073741824?(bytes/1073741824).toFixed(2)+' GB':Math.round(bytes/1048576)+' MB'
  }
  return {parseRelease,fileRelease,revision,resolver,hashEpisodes,resourceStatus,special,pack,describe,rssTokens,rssVersion,rssKeywords,rssMatches,rssRule,rssPreview,number,parseFile,canResume,position,size}
})()
if(typeof module!=='undefined')module.exports=episodes
