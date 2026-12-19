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

