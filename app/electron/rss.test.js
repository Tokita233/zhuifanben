const assert=require('node:assert/strict')
const {feedsFrom}=require('./feeds')
const health=require('../rss')
const hash='a'.repeat(40)
const now=Date.now(),old=new Date(now-17*86400000).toUTCString()
const [feed]=feedsFrom({folder:{'Mikan Project - 示例':{uid:'123',articles:[
  {title:'[甲] 例子 [01][1080p]',torrent:'https://example.invalid/'+hash,date:old},
  {title:'[甲] 例子 - 02 [1080p]',date:old},
  {title:'[乙] 例子 S02E03 [1080p]',date:old},
  {title:'[乙] 例子 [04(52)][1080p]',date:old}
]}}})
assert.equal(feed.name,'示例')
assert.deepEqual(feed.articles.map(x=>x.ep),[1,2,3,4])
assert(!JSON.stringify(feed).includes('https:'))
const g={t:{media:{progress:1,status:'watching'}},eps:new Map([[1,[{hash},{}]],[2,[{}]]]),order:[1,2]}
const issues=health(feed,g,[{ep:4}],now)
assert(issues.some(x=>x.includes('重复下载')))
assert(issues.some(x=>x.includes('漏下 · 3 话')))
assert(issues.some(x=>x.includes('甲 疑似停更')))
g.t.media.status='done'
assert(!health(feed,g,[],now).some(x=>x.includes('停更')))
console.log('RSS 解析、去重、漏集、在途任务和停更检测通过')
assert(!health({...feed,error:true},g,[],now).some(x=>x.includes('疑似')))

// A second, current group must not inherit the warning from the old group.
g.t.media.status='watching'
const actions={}
const messages=health(feed,g,[{ep:4}],now,actions)
assert.deepEqual(actions.stopped,['甲'])
assert.deepEqual(actions.missing,[3])
assert(!messages.some(x=>x.includes('乙 疑似停更')))
const current={...feed,articles:feed.articles.map(a=>({...a,time:now-60000}))}
assert(!health(current,g,[],now).some(x=>/疑似/.test(x)))
g.t.media.status='dropped'
assert(!health(feed,g,[],now).some(x=>/疑似/.test(x)))

// Mikan Public API v1 parsing: size, UTC timestamp normalization, metadata, mirror href & pagination.
const mikan=require('./mikan')
assert.equal(mikan.parseSizeBytes('288.1 MB'),Math.round(288.1*1024*1024))
assert.equal(mikan.parseSizeBytes('1.30 GB'),Math.round(1.30*1024*1024*1024))
assert.equal(mikan.parseSizeBytes(''),0)
const utcMs=mikan.parseUtcTime('2026-12-22T16:17:59.822862')
assert.equal(utcMs,Date.parse('2026-12-22T16:17:59.822862Z'))
assert.equal(mikan.parseUtcTime('2026-12-22T16:17:59+08:00'),Date.parse('2026-12-22T16:17:59+08:00'))
const apiHash='6f379201f814458a66945aedcdc48b17aa797c03'
const parsed=mikan.parseSearchApi({
  page:1,pageSize:60,total:106,hasMore:true,
  items:[
    {title:'[Prejudice-Studio] 示例 - 12 [1080P]',hash:apiHash,size:'288.1 MB',publishedAt:'2026-12-22T16:17:59.822862',
      magnetUrl:'magnet:?xt=urn:btih:'+apiHash,bangumiId:4058,bangumiTitle:'乱世千金',subtitleGroupId:1230,subtitleGroupName:'Prejudice-Studio'},
    {title:'[Prejudice-Studio] duplicate',hash:apiHash,size:'288.1 MB',publishedAt:'2026-12-22T16:17:59.822862',
      magnetUrl:'magnet:?xt=urn:btih:'+apiHash},
    {title:'invalid magnet',hash:'b'.repeat(40),magnetUrl:'http://invalid'}
  ]
},'https://mikanani.kas.pub')
assert.equal(parsed.list.length,1)
assert.equal(parsed.total,106)
assert.equal(parsed.hasMore,true)
assert.equal(parsed.list[0].href,'https://mikanani.kas.pub/Home/Episode/'+apiHash)
assert.equal(parsed.list[0].time,utcMs)
assert.equal(parsed.list[0].size,Math.round(288.1*1024*1024))
assert.equal(parsed.list[0].bangumiId,4058)
assert.equal(parsed.list[0].subtitleGroupId,1230)
console.log('蜜柑 Public API v1 解析检查通过')

// Regression: RSS auto-download keywords must use actual raw title tokens (e.g. CHS / CHT / 1920x1080),
// not translated Chinese display labels ("简中" / "繁中") that fail to match raw torrent titles.
const episodes=require('../episodes')
const chsTitles=Array.from({length:25},(_,i)=>'[LoliHouse] 某番剧 - '+String(i+1).padStart(2,'0')+' [WebRip 1080p HEVC-10bit AAC][CHS]')
const chtTitles=Array.from({length:25},(_,i)=>'[LoliHouse] 某番剧 - '+String(i+1).padStart(2,'0')+' [WebRip 1920x1080 HEVC-10bit AAC][CHT]')
assert.equal(episodes.rssVersion(chsTitles[0]),'简中 · 1080p')
assert.equal(episodes.rssVersion(chtTitles[0]),'繁中 · 1080p')
const chsKw=episodes.rssKeywords(chsTitles)
const chtKw=episodes.rssKeywords(chtTitles)
assert.equal(chsKw,'CHS 1080p')
assert.equal(chtKw,'CHT 1920x1080')
const all50=[...chsTitles,...chtTitles]
assert.equal(all50.filter(t=>episodes.rssMatches(t,{include:chsKw,exclude:'合集'})).length,25)
assert.equal(all50.filter(t=>episodes.rssMatches(t,{include:chtKw,exclude:'合集'})).length,25)
console.log('RSS CHS/CHT 原始关键词匹配检查通过')

// feedHealth customOffset support & subscription.js episodeFilter validation
const test=require('node:test')
const subscription=require('./subscription')

test('feedHealth customOffset overrides default and supports explicit 0 and resolver callbacks without title hardcoding',()=>{
  const offsetFeed={name:'冰之城墙 第2期',uid:'ice2',error:false,articles:[
    {title:'[甲] 冰之城墙 [15]',hash:'c'.repeat(40),ep:15,group:'甲',time:now-5*3600000},
    {title:'[甲] 冰之城墙 [16]',hash:'d'.repeat(40),ep:16,group:'甲',time:now-4*3600000}
  ]}
  const iceG={t:{media:{progress:1,total:12,status:'watching'}},eps:new Map([[1,[{hash:'c'.repeat(40)}]]]),order:[1]}
  const actCustom={}
  const warnCustom=health(offsetFeed,iceG,[],now,actCustom,14)
  assert.deepEqual(actCustom.missing,[2])
  assert(warnCustom.some(x=>x.includes('漏下 · 2 话')))

  // No title-specific hardcoded offset: default offset is 0 unless resolver/customOffset provides one.
  const chitoseFeed={name:'弹珠汽水瓶里的千岁同学',uid:'chi',error:false,articles:[
    {title:'[ANi] 弹珠汽水瓶里的千岁同学 - 14 [1080p]',hash:'e'.repeat(40),ep:14,group:'ANi',time:now-5*3600000}
  ]}
  const chiG={t:{media:{progress:0,total:24,status:'watching'}},eps:new Map(),order:[]}
  const actDefault={}, actZero={}, actResolver={}
  health(chitoseFeed,chiG,[],now,actDefault)
  assert.deepEqual(actDefault.missing,[14])
  health(chitoseFeed,chiG,[],now,actZero,0)
  assert.deepEqual(actZero.missing,[14])
  health(chitoseFeed,chiG,[],now,actResolver,a=>a.ep-13)
  assert.deepEqual(actResolver.missing,[1])
})

test('subscription.subscribe validates and applies draft.episodeFilter',async()=>{
  const plan={key:'4058-1230',url:'https://mikanani.me/RSS/Bangumi?bangumiId=4058&subgroupid=1230'}
  const makeMocks=()=>{
    const rules={}, posted=[]
    const get=async(route)=>{
      if(route==='app/preferences')return {rss_processing_enabled:true,rss_auto_downloading_enabled:true}
      if(route==='rss/items')return {feed:{url:plan.url}}
      if(route==='rss/rules')return rules
      throw Error('unexpected '+route)
    }
    const post=async(route,fields)=>{
      posted.push({route,fields})
      if(route==='rss/setRule')rules[fields.ruleName]=JSON.parse(fields.ruleDef)
    }
    return {rules,posted,get,post}
  }

  for(const bad of ['abc','9','-12','9-12-15','12345-','12-5',123]){
    const m=makeMocks()
    await assert.rejects(
      ()=>subscription.subscribe(plan,'新规则',m.get,m.post,{include:'1080p',exclude:'',episodeFilter:bad}),
      /请检查起始集数设置/
    )
  }

  for(const [input,expected] of [['9-','9-'],[' 9-12 ','9-12'],['',''],[undefined,'']]){
    const m=makeMocks()
    const status=await subscription.subscribe(plan,'新规则',m.get,m.post,{include:'1080p',exclude:'HEVC',episodeFilter:input})
    assert(status.includes('已关联'))
    assert.equal(m.rules['新规则'].episodeFilter,expected)
    assert.deepEqual(m.rules['新规则'].affectedFeeds,[plan.url])
  }
})

