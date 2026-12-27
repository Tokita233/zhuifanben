// 蜜柑可能沿用全季连号。优先使用同一下载任务对应的本地集数。
function feedHealth(feed,g,downloads,now=Date.now(),actions={},customOffset=null){
  actions.missing=[]
  actions.stopped=[]
  const warnings=[]
  if(feed.error)warnings.push('订阅读取异常 · 仅有缓存，暂停漏集和停更判断')
  if(!g)return warnings
  const offset=Number.isInteger(customOffset)&&customOffset>=0?customOffset:0
  const done=g.t.media.progress||0, have=new Map(), groups=new Map(), published=new Map()
  for(const [n,versions] of g.eps)for(const f of versions){
    if(!f.hash)continue
    const key=f.hash.toLowerCase(), ep=Number.isInteger(n)?n:0
    have.set(key,have.has(key)&&have.get(key)!==ep?0:ep)
  }
  const active=new Set(downloads.map(j=>j.ep))
  const dup=g.order.filter(n=>g.eps.get(n).length>1)
  for(const j of downloads)if(j.ep && (g.eps.has(j.ep)||downloads.filter(x=>x.ep===j.ep).length>1))dup.push(j.ep)
  if(dup.length)warnings.push('多版本或重复下载 · '+[...new Set(dup)].join('、')+' 话')
  if(feed.error)return warnings
  for(const a of feed.articles){
    const hash=a.hash?a.hash.toLowerCase():''
    const known=hash?have.get(hash):0
    const n=known>0?known:(typeof customOffset==='function'?customOffset(a):a.ep>offset?a.ep-offset:a.ep)
    if(!(n>0)||!Number.isInteger(n)||g.t.media.total>0&&n>g.t.media.total)continue
    published.set(n,Math.min(published.get(n)??Infinity,a.time||Infinity))
    if(!a.group)continue
    if(!groups.has(a.group))groups.set(a.group,{last:0,latest:0,used:false,eps:new Set()})
    const r=groups.get(a.group)
    r.last=Math.max(r.last,a.time);r.latest=Math.max(r.latest,n)
    r.used ||= Boolean(hash&&have.has(hash))
    r.eps.add(n)
  }
  if(g.t.media.status!=='watching')return warnings
  const missing=[...published].filter(([n,time])=>n>done&&!g.eps.has(n)&&!active.has(n)&&now-time>3600000).map(([n])=>n).sort((a,b)=>a-b)
  actions.missing=missing
  if(missing.length)warnings.push('疑似漏下 · '+missing.slice(0,12).join('、')+' 话')
  const newest=Math.max(0,...published.keys())
  for(const [name,r] of groups){
    if(r.used&&r.eps.size>=2&&r.last&&now-r.last>14*86400000&&newest-r.latest>=2){
      actions.stopped.push(name)
      warnings.push(name+' 疑似停更 · 止于 '+r.latest+' 话')
    }
  }
  return warnings
}
if(typeof module!=='undefined')module.exports=feedHealth
