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
