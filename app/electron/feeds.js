// 只保留关联所需的字段，不把带令牌的订阅链接传给页面。
const episodes=require('../episodes')
function feedsFrom(tree) {
  const list=[]
  if(!tree || typeof tree!=='object')return list
  function visit(folder) {
    for(const [label,feed] of Object.entries(folder)){
      if(!feed || typeof feed!=='object')continue
      if(!feed.url && !feed.articles){visit(feed);continue}
      const name=label.replace(/^Mikan Project\s*-\s*/i,'').trim()
      if(!name)continue
      const articles=[]
      for(const a of Object.values(feed.articles||{})){
        const title=String(a.title||'')
        const hash=String(a.torrentURL||a.torrent||'').match(/[a-f0-9]{40}/i)?.[0].toLowerCase()
        const {group}=episodes.describe(title)
        articles.push({title,hash,...episodes.parseRelease(title),group,time:Date.parse(a.date)||0})
      }
      list.push({name,uid:feed.uid||name,error:!!feed.hasError,articles})
    }
  }
  visit(tree)
  return list
}
module.exports={feedsFrom}
