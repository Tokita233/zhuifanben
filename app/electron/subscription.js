const {fetchText}=require('./netproxy')
const {decodeEntities,bangumiEpisodes}=require('./mikan')
const episodes=require('../episodes')
const mirror='https://mikanani.kas.pub'
const official='https://mikanani.me'
const hosts=[official,mirror,'https://mikanime.tv']

function feeds(tree){
  return Object.values(tree).flatMap(x=>!x||typeof x!=='object'?[]:typeof x.url==='string'?[x.url]:feeds(x))
}
function identity(url){
  try{
    const u=new URL(url)
    if(hosts.includes(u.origin)&&u.pathname.toLowerCase()==='/rss/bangumi'){
      const p=new URLSearchParams(u.search.toLowerCase())
      return p.get('bangumiid')+'-'+p.get('subgroupid')
    }
  }catch{}
}
function parse(html,hash,base){
  const body=decodeEntities(html)
  const link=body.match(/href=["']\/Home\/Bangumi\/(\d+)#(\d+)["'][^>]*>([^<]+)<\/a>/i)
  const release=body.match(/<title>\s*([^<>]+?)\s*-\s*Mikan Project\s*<\/title>/i)?.[1]
  if(!link||!release||!body.toLowerCase().includes('urn:btih:'+hash))throw Error('蜜柑未提供这部番的字幕组信息。')
  const [,id,groupId,title]=link
  const key=id+'-'+groupId
  const url=base+'/RSS/Bangumi?bangumiId='+id+'&subgroupid='+groupId
  if(!body.toLowerCase().includes(new URL(url).search.toLowerCase()))throw Error('蜜柑订阅地址与字幕组不一致。')
  return {title:title.trim(),group:episodes.describe(release).group,key,url}
}
const applies=(rule,url)=>rule.affectedFeeds?.includes(url)
function articles(tree,url){
  for(const x of Object.values(tree)){
    if(!x||typeof x!=='object')continue
    const found=x.url?(x.url===url?x.articles:null):articles(x,url)
    if(found)return Object.values(found)
  }
}
async function releases(url,existing,get){
  if(existing){
    const rows=await get('rss/items?withData=true').then(tree=>articles(tree,url)).catch(()=>[])
    if(rows?.length)return rows.map(a=>({title:a.title,hash:a.link?.match(/[a-f0-9]{40}/i)?.[0]})).filter(a=>a.title)
  }
  const xml=await fetchText(url,{timeoutMs:5000})
  return Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),([,item])=>({
    title:decodeEntities(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.replace(/^<!\[CDATA\[|\]\]>$/g,'')||''),
    hash:item.match(/Episode\/([a-f0-9]{40})/i)?.[1]
  })).filter(a=>a.title)
}
async function previewFromApi(hint,hash,base,sites){
  const bid=Number(hint?.bangumiId),gid=Number(hint?.subtitleGroupId)
  if(!Number.isInteger(bid)||bid<=0||!Number.isInteger(gid)||gid<=0)return null
  for(const site of sites){
    try{
      const res=await bangumiEpisodes(bid,{subtitleGroupId:gid,page:1,pageSize:100,timeoutMs:6000,site})
      const hit=res.list.find(a=>a.hash===hash)
      if(!hit)continue
      return {
        title:hit.bangumiTitle||String(hint.bangumiTitle||'').trim()||hit.title,
        group:hit.subtitleGroupName||episodes.describe(hit.title).group,
        key:bid+'-'+gid,
        url:base+'/RSS/Bangumi?bangumiId='+bid+'&subgroupid='+gid,
        entries:res.list.map(a=>({title:a.title,hash:a.hash}))
      }
    }catch{}
  }
  return null
}
async function preview(hash,get,hint){
  if(!/^[a-f0-9]{40}$/.test(hash))throw Error('无效的资源编号')
  const [items,rules]=await Promise.all([get('rss/items'),get('rss/rules')])
  const urls=feeds(items)
  const base=urls.some(u=>u.startsWith(mirror+'/RSS/Bangumi?'))?mirror:official
  const sites=[...new Set([base,official,mirror,'https://mikanime.tv'])]
  let plan=await previewFromApi(hint,hash,base,sites)
  let apiEntries=plan?.entries||null
  if(!plan){
    for(const site of sites){
      try{
        plan=parse(await fetchText(site+'/Home/Episode/'+hash,{timeoutMs:6000}),hash,base)
        break
      }catch{}
    }
  }
  if(!plan)throw Error('无法读取蜜柑番剧信息，请稍后重试。')
  const existing=urls.find(u=>identity(u)===plan.key)
  const choices=Object.entries(rules).filter(([,r])=>r.enabled).map(([name,r])=>({
    name,regex:r.useRegex,smart:r.smartFilter,ignore:r.ignoreDays,linked:applies(r,existing||plan.url),include:r.mustContain,exclude:r.mustNotContain,episode:r.episodeFilter,
    repairable:canRepair(r,existing)
  }))
  const entries=apiEntries?.length?apiEntries:await releases(existing||plan.url,existing,get).catch(()=>[])
  return {...plan,existing:!!existing,choices,entries,names:Object.keys(rules)}
}
function canRepair(rule,url){
  return Boolean(url&&rule.enabled&&!rule.useRegex&&!rule.smartFilter&&/^[1-9]\d{0,3}-$/.test(rule.episodeFilter)
    &&rule.affectedFeeds?.length===1&&applies(rule,url)
    &&[rule.mustContain,rule.mustNotContain].every(v=>typeof v==='string'&&v.length<=160&&!/[?*|\[\]]/.test(v)))
}
async function subscribe(plan,name,get,post,draft,repair=false){
  let filter
  if(draft){
    if(typeof name!=='string'||!name.trim()||name.length>64||name!==name.trim()||/[\\/\x00-\x1f]/.test(name)
      ||[draft.include,draft.exclude].some(v=>typeof v!=='string'||v.length>160||/[?*|\[\]]/.test(v)))throw Error('请检查规则名称和关键词。')
    if(draft.episodeFilter!=null&&typeof draft.episodeFilter!=='string')throw Error('请检查起始集数设置。')
    filter=episodes.rssRule(draft.include.trim(),draft.exclude.trim(),draft.episodeFilter?.trim())
  }
  const pref=await get('app/preferences')
  if(!pref.rss_processing_enabled||name&&!pref.rss_auto_downloading_enabled)
    throw Error('请先在 qB 开启 RSS 和所需的自动下载功能。')
  const find=async()=>feeds(await get('rss/items')).find(u=>identity(u)===plan.key)
  const read=async(creating=false)=>{
    const rules=await get('rss/rules')
    if(creating){
      if(Object.keys(rules).some(n=>n.toLowerCase()===name.toLowerCase()))throw Error('已有同名规则，请换个名字。')
      return {enabled:true,...filter,affectedFeeds:[]}
    }
    if(!Object.hasOwn(rules,name)||!rules[name].enabled||!Array.isArray(rules[name].affectedFeeds))throw Error('所选规则已改变，请重新打开订阅。')
    return rules[name]
  }
  const original=repair&&plan.choices?.find(c=>c.name===name&&c.repairable)
  if(repair&&(!original||draft))throw Error('请重新选择要修复的旧版规则。')
  if(name)await read(draft)
  let url=await find()
  if(repair&&!url)throw Error('订阅已改变，请重新打开订阅。')
  if(!url){
    try{await post('rss/addFeed',{url:plan.url,path:''})}
    catch(e){if(!await find())throw e}
    url=await find()
    if(!url)throw Error('qB 尚未确认添加订阅，请检查 RSS 列表。')
  }
  if(!name)return '已订阅整部番，未添加下载规则。'
  const rule=await read(draft)
  if(repair){
    if(!canRepair(rule,url)||original.include!==rule.mustContain||original.exclude!==rule.mustNotContain||original.episode!==rule.episodeFilter)
      throw Error('所选规则已改变，请重新打开订阅。')
    filter=episodes.rssRule(original.include,original.exclude,original.episode)
  }else if(applies(rule,url))return '已订阅，规则「'+name+'」已关联。'
  const updated=repair?{...rule,...filter}:{...rule,affectedFeeds:[...rule.affectedFeeds,url]}
  try{
    await post('rss/setRule',{ruleName:name,ruleDef:JSON.stringify(updated)})
    const saved=await read()
    if(!updated.affectedFeeds.every(u=>applies(saved,u)))throw Error('请检查 qB 规则。')
    if(filter?.useRegex&&Object.keys(filter).some(k=>saved[k]!==filter[k]))throw Error('请核对 qB 中的跳过已看条件。')
  }catch(e){throw Error('已订阅，关联规则未确认。'+e.message)}
  if(repair)return '已修复「'+name+'」的跳过已看条件。'
  return '已订阅整部番，已关联「'+name+'」。'
}
module.exports={preview,subscribe,parse}
