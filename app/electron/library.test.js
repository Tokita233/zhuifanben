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
const hanSrc=fs.readFileSync(path.join(__dirname,'../han.js'),'utf8')
const libSrc=fs.readFileSync(path.join(__dirname,'../library.js'),'utf8')
const helperSrc=libSrc.slice(0,libSrc.indexOf('function createLibrary('))
const ctx=vm.createContext({})
vm.runInContext(hanSrc+'\n'+helperSrc+'\nthis.matchTask=matchTask;this.seasonTag=seasonTag;this.titles=titles',ctx)
const taskNia={id:'nia',title:'乱世千金 倪亚·利斯顿',media:{jp:'凶乱令嬢ニア・リストン'}}
const taskIce1={id:'ice1',title:'冰之城墙',media:{total:24}}
const taskIce2={id:'ice2',title:'冰之城墙 第2期',media:{total:12}}
const taskApo3={id:'apo3',title:'药屋少女的呢喃 第3期',media:{total:24}}
const sampleTasks=[taskNia,taskIce1,taskIce2,taskApo3]
assert.equal(ctx.matchTask(parse('[Prejudice-Studio] 乱世千金倪亚·利斯顿转生为娇弱千金的弑神武人华丽无双录 Kyouran Reijou Nia Liston - 12 [B-Intl WEB-DL 1080P AVC 8Bit AAC MKV][简繁内封].mkv').series,sampleTasks),taskNia)
assert.equal(ctx.matchTask(parse('亂世千金倪亞．利斯頓 「凶乱令嬢ニア・リストン」 Nia Liston The Merciless Maiden S01E12 1080p 多國字幕.mkv').series,sampleTasks),taskNia)
assert.equal(ctx.matchTask('Kyouran Reijou Nia Liston',sampleTasks),taskNia)
assert.equal(ctx.matchTask('Kyouran Reijou Nia Liston S02',sampleTasks),null)
// Unmarked series title matches Season 1; explicit S02 matches Season 2; continuous ep 25 resolves to Season 2 ep 1 via resolver.
assert.equal(ctx.matchTask(parse('[SweetSub][冰之城墙][Koori no Jouheki][05][1080P][简日双语].mkv').series,sampleTasks),taskIce1)
assert.equal(ctx.matchTask(parse('[SweetSub][冰之城墙][The Ramparts of Ice S02][01][1080P].mkv').series,sampleTasks),taskIce2)
const iceRes=episodes.resolver(ctx.titles,sampleTasks).resolve(episodes.parseRelease('[SweetSub][冰之城墙][Koori no Jouheki][25][1080P][简日双语].mkv'))
assert.equal(iceRes.task,taskIce2)
assert.equal(iceRes.ep,1)
assert.equal(iceRes.offset,24)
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

// Unified episodes.parseFile & extended patterns (話, 【05】, [04(52)], EP05/Ep.05, paths, specials)
const test=require('node:test'),os=require('node:os'),http=require('node:http')
const lib=require('./library')

test('resume starts at three minutes and stops at the configured watched threshold',()=>{
  const resume=(seconds,ratio=.2,watched=.9)=>episodes.canResume({seconds,ratio},watched)
  assert.equal(episodes.canResume(undefined,.9),false)
  for(const seconds of [undefined,NaN,Infinity,-1,0,1,179.99])assert.equal(resume(seconds),false)
  assert.equal(resume(180),true)
  assert.equal(resume(181,0),false)
  assert.equal(resume(756,.89),true)
  assert.equal(resume(756,.9),false)
  assert.equal(resume(756,.8,.8),false)
})

test('episodes.parseFile unified patterns and library.parse delegation',()=>{
  for(const [input,expected] of [
    ['[Group] 某番剧 第05話 [1080p].mkv',{series:'某番剧',ep:5}],
    ['[Group] 某番剧 【05】[1080p].mkv',{series:'某番剧',ep:5}],
    ['[乙] 例子 [04(52)][1080p].mkv',{series:'例子',ep:4}],
    ['[乙] 例子 [04 (52)][1080p].mkv',{series:'例子',ep:4}],
    ['[Group] Example EP05 [1080p].mkv',{series:'Example',ep:5}],
    ['[Group] Example Ep.05 [1080p].mkv',{series:'Example',ep:5}],
    ['D:\\Anime\\Sub\\[Group] 某番剧 第05話 [1080p].mkv',{series:'某番剧',ep:5}],
    ['/mnt/anime/[Group] Example EP05 [1080p].flv',{series:'Example',ep:5}],
    ['[Group] Example - OVA 01 [1080p].mkv',{series:'Example',ep:0,special:true}]
  ]){
    assert.deepEqual(episodes.parseFile(input),expected)
    assert.deepEqual(parse(input),expected)
  }
  assert.equal(episodes.number('[Group] 某番剧 第05話 [1080p].mkv'),5)
  assert.equal(episodes.number('[Group] 某番剧 【05】[1080p].mkv'),5)
  assert.equal(episodes.number('[乙] 例子 [04 (52)][1080p].mkv'),4)
  assert.equal(episodes.number('[Group] Example EP05 [1080p].mkv'),5)
  assert.equal(episodes.number('[Group] Example Ep.05 [1080p].mkv'),5)
  assert.equal(episodes.number('[BeanSub][Kusuriya no Hitorigoto S3][11_59][CHS][1080P]'),11)

  // Verify episodes.js runs cleanly in browser-like global context without Node require/module
  const browserCtx=vm.createContext({})
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../episodes.js'),'utf8')+'\nthis.episodes=episodes',browserCtx)
  assert.deepEqual({...browserCtx.episodes.parseFile('D:\\Anime\\[Group] 某番剧 第05話 [1080p].mkv')},{series:'某番剧',ep:5})
})

test('async library scan, expanded media/sub formats, cookie auth, and torrentAction',async(t)=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zhuifan-lib-test-'))
  const showDir=path.join(tmp,'Show')
  fs.mkdirSync(showDir,{recursive:true})
  const fFlv=path.join(showDir,'[Group] Example EP01 [1080p].flv')
  const fWmv=path.join(showDir,'[Group] Example 【02】[1080p].wmv')
  const fRmvb=path.join(showDir,'[Group] Example 第03話 [1080p].rmvb')
  fs.writeFileSync(fFlv,'video1')
  fs.writeFileSync(fWmv,'video2')
  fs.writeFileSync(fRmvb,'video3')
  fs.writeFileSync(path.join(showDir,'[Group] Example EP01 [1080p].vtt'),'WEBVTT')
  fs.writeFileSync(path.join(showDir,'[Group] Example 【02】[1080p].chs.sup'),'SUP')
  fs.writeFileSync(path.join(showDir,'[Group] Example 第03話 [1080p].sub'),'SUB')

  const validHash='a'.repeat(40)
  let loginCalls=0, stopCalls=0, pauseCalls=0, startCalls=0, resumeCalls=0, deleteCalls=[], useQb4=false
  let torrentState='downloading', torrentProgress=0.5

  const server=http.createServer((req,res)=>{
    const chunks=[]
    req.on('data',c=>chunks.push(c))
    req.on('end',()=>{
      const body=Buffer.concat(chunks).toString('utf8')
      if(req.url==='/api/v2/auth/login'){
        loginCalls++
        const params=new URLSearchParams(body)
        if(params.get('username')==='admin'&&params.get('password')==='secret'){
          res.writeHead(200,{'Set-Cookie':'SID=test-sid-123; HttpOnly; Path=/'})
          res.end('Ok.')
        }else{
          res.writeHead(200)
          res.end('Fails.')
        }
        return
      }
      if(!String(req.headers.cookie||'').includes('SID=test-sid-123')){
        res.writeHead(403)
        res.end('Forbidden')
        return
      }
      if(req.url==='/api/v2/app/version'){
        res.writeHead(200);res.end('v5.0.3');return
      }
      if(req.url.startsWith('/api/v2/torrents/info')){
        res.writeHead(200,{'Content-Type':'application/json'})
        res.end(JSON.stringify([{
          name:'Example EP01',hash:validHash,content_path:fFlv,
          progress:torrentProgress,dlspeed:102400,state:torrentState
        }]))
        return
      }
      if(req.url.startsWith('/api/v2/rss/items')){
        res.writeHead(200,{'Content-Type':'application/json'})
        res.end(JSON.stringify({}))
        return
      }
      if(req.url==='/api/v2/torrents/stop'){
        stopCalls++
        if(useQb4){res.writeHead(404);res.end('Not Found');return}
        res.writeHead(200);res.end();return
      }
      if(req.url==='/api/v2/torrents/pause'){
        pauseCalls++;res.writeHead(200);res.end();return
      }
      if(req.url==='/api/v2/torrents/start'){
        startCalls++
        if(useQb4){res.writeHead(404);res.end('Not Found');return}
        res.writeHead(200);res.end();return
      }
      if(req.url==='/api/v2/torrents/resume'){
        resumeCalls++;res.writeHead(200);res.end();return
      }
      if(req.url==='/api/v2/torrents/delete'){
        deleteCalls.push(Object.fromEntries(new URLSearchParams(body)))
        res.writeHead(200);res.end();return
      }
      res.writeHead(404);res.end()
    })
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const port=server.address().port
  const baseUrl='http://127.0.0.1:'+port
  t.after(async()=>{
    lib.configure()
    await new Promise(resolve=>server.close(resolve))
    fs.rmSync(tmp,{recursive:true,force:true})
  })

  // status() authenticates with unsaved credentials without modifying active config
  const st=await lib.status({root:tmp,qb:baseUrl,qbUser:'admin',qbPass:'secret'},true)
  assert.equal(st.qB,true)
  assert.equal(st.root,true)
  assert.equal(loginCalls,1)

  // configure() + scan(): authenticates once, filters incomplete fFlv, detects expanded formats & subs
  assert.equal(lib.configure({root:tmp,qb:baseUrl,qbUser:'admin',qbPass:'secret'}),true)
  const scan1=await lib.scan(true)
  assert.equal(scan1.online,true)
  assert.equal(scan1.downloads.length,1)
  assert.equal(scan1.files.length,2)
  assert.deepEqual(scan1.files.map(f=>f.ep).sort((a,b)=>a-b),[2,3])
  assert(scan1.files.every(f=>f.sub===true))
  const loginsAfterFirstScan=loginCalls
  assert.equal(loginsAfterFirstScan,2) // 1 from status(), 1 shared login for scan()

  // Subsequent scan while torrent finishes: incomplete set changes -> re-walks & exposes fFlv with hash
  torrentProgress=1
  torrentState='uploading'
  const scan2=await lib.scan(false)
  assert.equal(scan2.files.length,3)
  const ep1=scan2.files.find(f=>f.ep===1)
  assert(ep1&&ep1.sub===true&&ep1.hash===validHash)
  assert.equal(loginCalls,loginsAfterFirstScan) // reused SID cookie

  // Clean scan(false) with active fs.watch and unchanged incomplete set reuses cache without disk readdir
  const origReaddir=fs.promises.readdir
  let readdirCount=0
  fs.promises.readdir=(...args)=>{readdirCount++;return origReaddir.apply(fs.promises,args)}
  try{
    const scan3=await lib.scan(false)
    assert.equal(scan3.files.length,3)
    assert.equal(readdirCount,0)
  }finally{
    fs.promises.readdir=origReaddir
  }

  // torrentAction validation + qB 5.x + qB 4.x fallback + delete flags
  await assert.rejects(()=>lib.torrentAction('bad-hash','pause'),/无效的任务编号/)
  await assert.rejects(()=>lib.torrentAction('A'.repeat(40),'pause'),/无效的任务编号/)
  await assert.rejects(()=>lib.torrentAction(validHash,'unknown'),/不支持的任务操作/)

  await lib.torrentAction(validHash,'pause')
  await lib.torrentAction(validHash,'resume')
  assert.equal(stopCalls,1)
  assert.equal(pauseCalls,0)
  assert.equal(startCalls,1)
  assert.equal(resumeCalls,0)

  useQb4=true
  await lib.torrentAction(validHash,'pause')
  await lib.torrentAction(validHash,'resume')
  assert.equal(stopCalls,2)
  assert.equal(pauseCalls,1)
  assert.equal(startCalls,2)
  assert.equal(resumeCalls,1)

  await lib.torrentAction(validHash,'delete')
  await lib.torrentAction(validHash,'deleteWithFiles')
  assert.deepEqual(deleteCalls,[
    {hashes:validHash,deleteFiles:'false'},
    {hashes:validHash,deleteFiles:'true'}
  ])
})


