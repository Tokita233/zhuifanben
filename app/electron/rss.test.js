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

