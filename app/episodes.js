// Shared release metadata for local files, RSS and the search list.
const episodes=(()=>{
  const special=/(?:^|[^a-z])(?:OVA|OAD|SP|NCOP|NCED|SPECIAL|PV)(?:\d+)?(?![a-z])|番外|特[別别]篇|剧场版|劇場版/i
  const pack=/合集|全集|全套|批量|\d+\s*[-~至]\s*\d+(?:话|話|集|[\]】])/i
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
  function number(name){
    const text=name.normalize('NFKC').replace(/(S\d+E\d+)\.\d{3}(?=\.|\s|$)/ig,'$1 ')
    if(pack.test(text)||special.test(text))return 0
    const m=text.match(/(?:S\d+E|第\s*|[\[【]\s*(?:EP\.?\s*)?|\s-\s*(?:EP\.?\s*)?|\bEP\.?\s*)(\d{1,4}(?:\.\d+)?)(?=(?:_\d+)?(?:v\d+)?(?:话|話|集|[\]】(\s]|\.(?!\d)|$))/i)
    const n=Number(m?.[1])
    return Number.isInteger(n)&&n>0&&n<1900&&![480,720,1080].includes(n)?n:0
  }
  function parseFile(file){
    const base=String(file||'').replace(/^.*[\\/]/,'').replace(/\.[^.]+$/,'')
    const name=base.replace(/^(?:【[^】]+】|\[[^\]]+\])\s*/,'')
    if(special.test(name)){
      const series=name.replace(/[\s.\-_\[【]*(?:OVA|OAD|SP|NCOP|NCED|SPECIAL|PV|番外|特[別别]篇|剧场版|劇場版)(?![a-z]).*$/i,'').trim()
      return {series:series||name,ep:0,special:true}
    }
    // In S02E03.021 the second number is an absolute episode, not a fraction.
    const re=/(?:[ .\-_]+S(\d+)E| +\- +(?:EP\.?\s*)?|[ .\-_]+EP\.?\s*|\bEP\.?\s*|[\[【]\s*(?:EP\.?\s*)?|(?: +\- +|\s*)第\s*| (?=\d+【))(\d{1,4}(?:\.\d+)?)(?=(?:_\d+|v\d|\s*[(\（]\d+[)\）]|[\]】]|话|話|集|【|\s|\.|$))/ig
    let match
    while((match=re.exec(name))){
      const raw=match[2]
      const ep=match[1]&&/\.\d{3}$/.test(raw)?parseInt(raw,10):Number(raw)
      if(ep>=1900)continue
      const title=name.slice(0,match.index).replace(/^[\[【]([^\]】]*)[\]】]$/,'$1').replace(/\./g,' ').replace(/\s+-\s*$/,'').trim()
      return {series:title+(match[1]?' S'+match[1]:''),ep}
    }
    return {series:name,ep:0}
  }
  function position(play){
    const n=Math.max(0,Math.floor(play?.seconds||0))
    return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
  }
  function size(bytes){
    if(!bytes)return ''
    return bytes>=1073741824?(bytes/1073741824).toFixed(2)+' GB':Math.round(bytes/1048576)+' MB'
  }
  return {special,pack,describe,rssTokens,rssVersion,rssKeywords,rssMatches,number,parseFile,position,size}
})()
if(typeof module!=='undefined')module.exports=episodes
