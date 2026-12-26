const assert = require('node:assert/strict')
const {parse, play} = require('./library')
for (const [name, series, ep] of [
  ['[BeanSub][Kusuriya no Hitorigoto S3][11_59][CHS][1080P].mp4','Kusuriya no Hitorigoto S3',11],
  ['[ANi] 彈珠汽水瓶裡的千歲同學 - 13.5 [1080P].mp4','彈珠汽水瓶裡的千歲同學',13.5],
  ['【FSD粉羽社】名侦探光之美少女[42][v2].mp4','名侦探光之美少女',42],
  ['The.Ramparts.of.Ice.S02E11.Weekend.1080p.mkv','The Ramparts of Ice S02',11],
  ['Cyberpunk.Edgerunners.S02E03.021.1080p.mkv','Cyberpunk Edgerunners S02',3],
  ['[smzase] Kyouran Reijou Nia Liston - S01E10 - [CHS].mp4','Kyouran Reijou Nia Liston S01',10],
  ['[FLsnow][Star-Detective_Precure][44][CHS][1080p].mp4','Star-Detective_Precure',44]
]) assert.deepEqual(parse(name),{series,ep})
assert.throws(()=>play('C:\\outside.mp4'))
console.log('解析和播放范围检查通过')

const episodes=require('../episodes')
const hash=require('../magnet')
assert.equal(parse('Example.S02E03.021.1080p.mkv').ep,3)
assert.equal(parse('[Group] Example - OVA 01 [1080p].mkv').ep,0)
assert.equal(episodes.number('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P][简日双语]'),25)
assert.equal(episodes.number('Example.S02E03.021.1080p.mkv'),3)
for(const title of ['例子 [01-12]','例子 [13.5]','例子 [OVA 01]','[Group] 例子 - SP01 [1080p]','例子 [12] 合集','例子 [1080p]'])assert.equal(episodes.number(title),0)
assert.equal(episodes.position({seconds:756.8}),'12:36')
assert.equal(episodes.describe('[Group] Title [1920x1080][CHS]').quality,'1080p')
assert.equal(hash('magnet:?xt=urn:btih:'+'A'.repeat(32)),'0'.repeat(40))
assert.equal(hash('magnet:?xt=urn:btih:'+'B'.repeat(40)),'b'.repeat(40))
assert.equal(hash('magnet:?xt=urn:btih:'+'a'.repeat(40)+'&xt=bad'),'')

// Regression: bilingual / S01-omitted / jp-title local filenames must match the right anime,
// while conflicting seasons must not cross-match.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const libSrc=fs.readFileSync(path.join(__dirname,'../library.js'),'utf8')
const helperSrc=libSrc.slice(0,libSrc.indexOf('function createLibrary('))
const ctx=vm.createContext({})
vm.runInContext(helperSrc+'\nthis.matchTask=matchTask;this.seasonTag=seasonTag',ctx)
const taskNia={id:'nia',title:'乱世千金 倪亚·利斯顿',media:{jp:'凶乱令嬢ニア・リストン'}}
const taskIce1={id:'ice1',title:'冰之城墙',media:{}}
const taskIce2={id:'ice2',title:'冰之城墙 第2期',media:{}}
const taskApo3={id:'apo3',title:'药屋少女的呢喃 第3期',media:{}}
const sampleTasks=[taskNia,taskIce1,taskIce2,taskApo3]
assert.equal(ctx.matchTask(parse('[Prejudice-Studio] 乱世千金倪亚·利斯顿转生为娇弱千金的弑神武人华丽无双录 Kyouran Reijou Nia Liston - 12 [B-Intl WEB-DL 1080P AVC 8Bit AAC MKV][简繁内封].mkv').series,sampleTasks),taskNia)
assert.equal(ctx.matchTask(parse('亂世千金倪亞．利斯頓 「凶乱令嬢ニア・リストン」 Nia Liston The Merciless Maiden S01E12 1080p 多國字幕.mkv').series,sampleTasks),taskNia)
assert.equal(ctx.matchTask('Kyouran Reijou Nia Liston',sampleTasks),taskNia)
assert.equal(ctx.matchTask('Kyouran Reijou Nia Liston S02',sampleTasks),null)
assert.equal(ctx.matchTask(parse('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P][简日双语].mkv').series,sampleTasks),taskIce2)
assert.equal(ctx.matchTask('冰之城墙 S01',sampleTasks),taskIce1)
assert.equal(ctx.matchTask('冰之城墙 第2期',sampleTasks),taskIce2)
assert.equal(ctx.matchTask('药屋少女的呢喃 S02',sampleTasks),null)
assert.equal(ctx.seasonTag('Foo S01E12'),1)
assert.equal(ctx.seasonTag('Foo 第2季'),2)
console.log('别名包含匹配与分季隔离检查通过')

// Regression: active hiatus suppresses "找第 X 话" only when next episode is not confirmed by RSS/local
// and not behind earlier already-aired episodes.
const airSrc=fs.readFileSync(path.join(__dirname,'../air-count.js'),'utf8')
const nsMatch=libSrc.match(/function nextState\(t\)\{[\s\S]*?\n  \}/)
assert(nsMatch,'nextState not found')
function evalNextState(t,g,aired,today,jobs=[]){
  const c=vm.createContext({
    byTask:new Map([[t.id,g]]),jobs,scanError:false,data:{online:true},
    airedCount:()=>aired,todayStr:()=>today
  })
  vm.runInContext(airSrc+'\nthis.fn=('+nsMatch[0]+')',c)
  return c.fn(t)
}
const pausedTask={id:'item',kind:'media',media:{status:'watching',progress:10,total:11,startDate:'2026-10-09',pauseFrom:'2026-12-21',pauseTo:'2026-12-27'}}
const st1=evalNextState(pausedTask,{eps:new Map(),order:[5,6,7,8,9,10],published:0},11,'2026-12-26')
assert.equal(st1.missing,false)
assert.equal(st1.paused,true)
const st2=evalNextState(pausedTask,{eps:new Map(),order:[5,6,7,8,9,10],published:11},11,'2026-12-26')
assert.equal(st2.missing,true)
assert.equal(st2.paused,false)
const st3=evalNextState({...pausedTask,media:{...pausedTask.media,progress:8}},{eps:new Map(),order:[5,6,7,8],published:0},11,'2026-12-26')
assert.equal(st3.missing,true)
assert.equal(st3.paused,false)
const st4=evalNextState(pausedTask,{eps:new Map(),order:[5,6,7,8,9,10],published:0},11,'2026-12-28')
assert.equal(st4.missing,true)
assert.equal(st4.paused,false)
console.log('停更期按钮状态检查通过')


