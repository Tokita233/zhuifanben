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
  return {special,pack,describe,number,position,size}
})()
if(typeof module!=='undefined')module.exports=episodes
