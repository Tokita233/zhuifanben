const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {normalize,defaults}=require('./library-config');
const Store=require('./store');
test('library defaults and local endpoint validation',()=>{
  assert.deepEqual(normalize(),defaults);
  assert.deepEqual(normalize({root:'C:/anime/',player:'D:/players/dandanplay.exe',qb:'localhost:8090'}),{
    root:'C:\\anime\\',player:'D:\\players\\dandanplay.exe',qb:'http://localhost:8090'
  });
  for(const qb of ['https://example.com','http://evil@localhost','ftp://localhost','http://localhost/api','http://localhost/?token=1'])assert.throws(()=>normalize({qb}));
  for(const player of ['relative.exe','\\\\server\\app.exe','C:\\file.txt'])assert.throws(()=>normalize({player}));
});
test('isolated settings save, reopen and restore keeps original data',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zhuifan-settings-test-'));
 try{
   const file=path.join(tmp,'todos.json');
   const old={tasks:[{id:'fixture'}],settings:{theme:'dark',dailySummary:false}};
   const first=new Store(file,{backup:true,prefix:'todos'});
   first.write(old);
   const changed={...old,settings:{...old.settings,downloads:{...defaults,qb:'http://127.0.0.1:8090'},watchPercent:85,watchSync:false,autoRss:false}};
   first.write(changed,{forceBackup:true});
   const reopened=new Store(file,{backup:true,prefix:'todos'});
   assert.deepEqual(reopened.read(),changed);
   const previous=JSON.parse(fs.readFileSync(reopened.listBackups()[0].path,'utf8'));
   reopened.write(previous,{forceBackup:true});
   assert.deepEqual(reopened.read(),old);
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
});

const {bundle,restore}=require('./restore')
test('backup roundtrip, local paths, old backups and rollback on write failure',t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zhuifan-restore-'))
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
 const stores={}
 for(const key of ['dataStore','uiStore','prefStore'])stores[key]=new Store(path.join(tmp,key+'.json'),{backup:true})
 const {dataStore,uiStore,prefStore}=stores
 const old={tasks:[{title:'原记录'}],settings:{downloads:defaults}}
 const ui={downloadNotify:false,widget:{visible:true,opacity:.88}}
 const prefs={localBindings:'[["A",{"id":"2"}]]'}
 uiStore.write(ui);prefStore.write(prefs);dataStore.write(old)
 dataStore.bundle=d=>bundle(d,ui,prefStore.read())
 dataStore.snapshot(true)
 const copy=JSON.parse(fs.readFileSync(dataStore.listBackups()[0].path,'utf8'))
 assert.equal(copy.settings.downloads,undefined)
 assert.deepEqual(copy.preferences.library,prefs)
 const data={tasks:[{title:'导入测试'}],settings:{downloads:{qb:'invalid-endpoint'}}}
 const candidate=bundle(data,{downloadNotify:true,widget:{visible:false}},{defaultVersions:'[]'})
 const write=dataStore.write
 dataStore.write=()=>{throw Error('模拟失败')}
 assert.throws(()=>restore(candidate,ui,stores),/模拟失败/)
 assert.deepEqual(dataStore.read(),old)
 assert.deepEqual(uiStore.read(),ui)
 assert.deepEqual(prefStore.read(),prefs)
 dataStore.write=write
 const next=restore(candidate,ui,stores)
 assert.equal(next.widget.visible,false)
 assert.equal(next.downloadNotify,true)
 assert.deepEqual(dataStore.read().settings.downloads,defaults)
 assert.deepEqual(prefStore.read(),{defaultVersions:'[]'})
 restore(copy,next,stores)
 assert.deepEqual(dataStore.read(),old)
 assert.deepEqual(uiStore.read(),ui)
 assert.deepEqual(prefStore.read(),prefs)
 restore(data,ui,stores)
 assert.deepEqual(dataStore.read().settings.downloads,defaults)
 assert.deepEqual(prefStore.read(),prefs)
})

test('library-config allowLan, private LAN hosts, credentials, and public host rejection',()=>{
  // Private LAN hosts rejected when allowLan is not enabled
  for(const qb of ['192.168.1.10:8080','10.0.0.5:8080','172.16.0.2:8080','nas.local:8080','homelab:8080']){
    assert.throws(()=>normalize({qb}));
  }
  // Private LAN hosts, .local, and single-label hostnames allowed when allowLan is true
  for(const [qb,expected] of [
    ['10.0.0.5:8080','http://10.0.0.5:8080'],
    ['172.16.0.1:8080','http://172.16.0.1:8080'],
    ['172.31.255.254:8080','http://172.31.255.254:8080'],
    ['192.168.1.10:8080','http://192.168.1.10:8080'],
    ['https://nas.local:8443','https://nas.local:8443'],
    ['homelab:8080','http://homelab:8080'],
    ['127.0.0.1:8080','http://127.0.0.1:8080']
  ]){
    const cfg=normalize({qb,allowLan:true,qbUser:' admin ',qbPass:'s3cr3t'});
    assert.equal(cfg.qb,expected);
    assert.equal(cfg.allowLan,true);
    assert.equal(cfg.qbUser,'admin');
    assert.equal(cfg.qbPass,'s3cr3t');
  }
  // Public domains, public IPs, credentials in URL, paths, query, hash, and non-http protocols still rejected
  for(const qb of [
    'https://example.com',
    'http://8.8.8.8:8080',
    'http://172.15.0.1:8080',
    'http://172.32.0.1:8080',
    'http://192.169.1.1:8080',
    'http://192.168.1.1.nip.io:8080',
    'http://user:pass@192.168.1.10:8080',
    'http://192.168.1.10:8080/api',
    'http://192.168.1.10:8080/?token=1',
    'http://192.168.1.10:8080/#frag',
    'ftp://192.168.1.10:8080'
  ]){
    assert.throws(()=>normalize({qb,allowLan:true}));
  }
});

test('Store atomic writes retry transient EPERM/EBUSY and clean up temp files on failure',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zhuifan-store-atomic-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const file=path.join(tmp,'todos.json');
  const store=new Store(file,{backup:false});
  store.write({tasks:[{id:'initial'}]});

  const origRename=fs.renameSync;
  t.after(()=>{ fs.renameSync=origRename; });

  // Simulate 2 transient EPERM failures followed by success
  let attempts=0;
  fs.renameSync=(src,dest)=>{
    attempts++;
    if(attempts<=2){
      const err=new Error('simulated lock');
      err.code=attempts===1?'EPERM':'EBUSY';
      throw err;
    }
    return origRename(src,dest);
  };
  store.write({tasks:[{id:'updated'}]});
  assert.equal(attempts,3);
  assert.deepEqual(store.read(),{tasks:[{id:'updated'}]});
  assert.deepEqual(fs.readdirSync(tmp).filter(f=>f.endsWith('.tmp')),[]);

  // Simulate persistent EPERM failure -> throws, cleans up temp file, keeps previous content
  fs.renameSync=()=>{
    const err=new Error('locked forever');
    err.code='EPERM';
    throw err;
  };
  assert.throws(()=>store.write({tasks:[{id:'lost'}]}),/locked forever/);
  assert.deepEqual(fs.readdirSync(tmp).filter(f=>f.endsWith('.tmp')),[]);
  assert.deepEqual(store.read(),{tasks:[{id:'updated'}]});
});

const backup=require('./backup');
test('backup skips node_modules/.git and trims source-backups and before-upgrade to latest 5 folders',async(t)=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zhuifan-backup-test-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const root=path.join(tmp,'app');
  const dataDir=path.join(tmp,'data');
  fs.mkdirSync(path.join(root,'node_modules','pkg'),{recursive:true});
  fs.mkdirSync(path.join(root,'.git','objects'),{recursive:true});
  fs.mkdirSync(dataDir,{recursive:true});
  fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({version:'1.2.3'}));
  fs.writeFileSync(path.join(root,'index.js'),'console.log(1)');
  fs.writeFileSync(path.join(root,'node_modules','pkg','big.js'),'skip-me');
  fs.writeFileSync(path.join(root,'.git','objects','pack'),'skip-git');
  fs.writeFileSync(path.join(dataDir,'todos.json'),JSON.stringify({tasks:[]}));

  // Pre-seed 6 older folders in both source-backups and before-upgrade
  const srcBackups=path.join(dataDir,'source-backups');
  const upgBackups=path.join(dataDir,'before-upgrade');
  const baseSec=Math.floor(Date.now()/1000)-1000;
  for(let i=1;i<=6;i++){
    for(const parent of [srcBackups,upgBackups]){
      const d=path.join(parent,'old-0'+i);
      fs.mkdirSync(d,{recursive:true});
      const ts=baseSec+i*10;
      fs.utimesSync(d,ts,ts);
    }
  }

  await backup.runBackup(root,dataDir);

  const keptSrc=fs.readdirSync(srcBackups).sort();
  const keptUpg=fs.readdirSync(upgBackups).sort();
  assert.equal(keptSrc.length,5);
  assert.equal(keptUpg.length,5);
  assert(!keptSrc.includes('old-01')&&!keptSrc.includes('old-02'));
  assert(!keptUpg.includes('old-01')&&!keptUpg.includes('old-02'));
  const latest=keptSrc.find(n=>n.startsWith('1.2.3-'));
  assert(latest,'new versioned backup folder should exist');
  assert(fs.existsSync(path.join(srcBackups,latest,'index.js')));
  assert(!fs.existsSync(path.join(srcBackups,latest,'node_modules')));
  assert(!fs.existsSync(path.join(srcBackups,latest,'.git')));
  assert(fs.existsSync(path.join(upgBackups,latest,'todos.json')));
});
