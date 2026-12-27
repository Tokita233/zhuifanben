// Only preloaded by --verify, before any application module is loaded.
const fs=require('node:fs'), path=require('node:path')
const data=process.env.ZFB_LITE_DATA
if(!/^ZFB-test-[a-f0-9]{32}$/.test(path.basename(data))) throw Error('Expected test profile')
const root=path.join(data,'动画')
fs.mkdirSync(root)
const downloads={root,player:path.join(data,'mock.exe'),qb:'http://127.0.0.1:8080'}
const task={id:'demo',title:'测试番剧',kind:'media',date:'2026-10-01',time:'19:00',tags:['测试'],repeat:{type:'weekly',weekdays:[4],interval:1,endMode:'count',count:12},media:{progress:0,total:12,status:'watching',type:'动画',startDate:'2026-10-01',quarter:'202610'}}
fs.writeFileSync(path.join(data,'todos.json'),JSON.stringify({tasks:[task],settings:{downloads}}),{flag:'wx'})
fs.writeFileSync(path.join(root,'测试番剧 - 01.mp4'),'test')
const app=file=>require(path.join(process.cwd(),'electron',file))
const hash='e'.repeat(40),title='[测试组] 测试番剧 - 03 [简繁][1080p]'
app('ag').searchResources=async()=>[]
app('mikan').searchResource=async()=>({ok:true,list:[{title,magnet:'magnet:?xt=urn:btih:'+hash}]})
const bgmSample={id:400602,source:'bangumi',title:'葬送的芙莉莲',cn:'葬送的芙莉莲',native:'葬送のフリーレン',startDate:'2023-09-29',episodes:28,score:8.5,rank:43,platform:'TV',cover:'',summary:'魔法使芙莉莲踏上了知晓人心的旅途。',genres:['奇幻','治愈','冒险'],aliases:['葬送的芙莉莲','葬送のフリーレン'],url:'https://bgm.tv/subject/400602',weekday:new Date().getDay()}
app('bangumi').fetchCalendar=async()=>({ok:true,days:[{weekday:new Date().getDay(),label:'今日',items:[bgmSample]}],fetchedAt:Date.now(),fromCache:false})
app('bangumi').searchAnime=async()=>[bgmSample]
const sub=app('subscription')
sub.preview=async()=>({title:'测试番剧',group:'测试组',entries:Array.from({length:11},(_,i)=>({title:'[测试组] 测试番剧 - '+(i+1)+' [1080p][简繁]'})),choices:[{name:'单'},{name:'简日',include:'简日'}],key:'45-78',url:'https://mikanani.me/RSS/Bangumi?bangumiId=45&subgroupid=78'})
const rules={'单':{enabled:true,affectedFeeds:[],savePath:root}},feeds={'Mikan Project - 测试番剧':{uid:'demo',articles:{}}}
global.fetch=async (url,opts)=>{
  if(!String(url).startsWith(downloads.qb+'/api/v2/'))throw Error('Offline test')
  if(url.endsWith('/app/preferences'))return Response.json({rss_processing_enabled:true,rss_auto_downloading_enabled:true})
  if(new URL(url).pathname.endsWith('/rss/items'))return Response.json(feeds)
  if(url.endsWith('/rss/rules'))return Response.json(rules)
  if(url.endsWith('/rss/addFeed')){feeds.mock={url:opts.body.get('url')};return new Response('')}
  if(url.endsWith('/rss/setRule')){
    const rule=JSON.parse(opts.body.get('ruleDef'))
    if(rule.affectedFeeds[0]===feeds.mock.url&&rule.savePath===root)fs.writeFileSync(path.join(data,'rule-ok'),'ok')
    rules[opts.body.get('ruleName')]=rule
    return new Response('')
  }
  if(opts?.method==='POST')throw Error('Offline test')
  if(url.endsWith('/app/version'))return new Response('v5.2.4')
  const job={name:'测试番剧 - 02',hash:'b'.repeat(40),content_path:path.join(root,'测试番剧 - 02.mp4'),progress:.68,dlspeed:4096,state:'downloading'}
  return Response.json([job])
}
