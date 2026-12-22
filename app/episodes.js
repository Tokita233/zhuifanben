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
  function rssVersion(title){
    const text=title.normalize('NFKC').replace(/^[【\[][^】\]]+[】\]]/,'')
    const start=text.search(/(?:\[|【| - )\d{1,4}(?:v\d+)?(?:\]|】|\s)/i)
    const tag=text.slice(Math.max(0,start)).match(/(?:简繁|簡繁|繁简|繁簡|简日|簡日|繁日|简体|簡體|繁体|繁體|简中|簡中|繁中|简英|繁英|(?:CHS|CHT)(?:[&+/ _-]*(?:CHS|CHT|JPN|ENG))*|简|簡|繁)(?:中文)?(?:双语|雙語|内封|內封|内嵌|內嵌|外挂|外掛|字幕)*/i)?.[0]
    const lang=tag?.replace(/CHS/ig,'简中').replace(/CHT/ig,'繁中').replace(/JPN/ig,'日语').replace(/ENG/ig,'英语')
    const quality=describe(text).quality||text.match(/\b(?:1440|4320|576)p\b/i)?.[0]
    return (lang||(/无字幕|無字幕/i.test(text)?'无字幕':'字幕未标明'))+' · '+(quality||'分辨率未标明')
  }
  function rssMatches(title,rule){
    const lower=title.toLowerCase()
    const matches=v=>v.toLowerCase().split('|').some(part=>part.trim().split(/\s+/).every(word=>lower.includes(word)))
    return (!rule.include||matches(rule.include))&&(!rule.exclude||!matches(rule.exclude))
  }
  function number(name){
    const text=name.normalize('NFKC').replace(/(S\d+E\d+)\.\d{3}(?=\.|\s|$)/ig,'$1 ')
    if(pack.test(text)||special.test(text))return 0
    const m=text.match(/(?:S\d+E|第\s*|[\[【]\s*|\s-\s*(?:EP)?|\bEP)(\d{1,4}(?:\.\d+)?)(?=(?:v\d+)?(?:话|話|集|[\]】(\s]|\.(?!\d)|$))/i)
    const n=Number(m?.[1])
    return Number.isInteger(n)&&n>0&&n<1900&&![480,720,1080].includes(n)?n:0
  }
  function position(play){
    const n=Math.max(0,Math.floor(play?.seconds||0))
    return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
  }
  function size(bytes){
    if(!bytes)return ''
    return bytes>=1073741824?(bytes/1073741824).toFixed(2)+' GB':Math.round(bytes/1048576)+' MB'
  }
  return {special,pack,describe,rssVersion,rssMatches,number,position,size}
})()
if(typeof module!=='undefined')module.exports=episodes
