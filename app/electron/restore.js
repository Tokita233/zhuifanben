const fs=require('node:fs')
function preferences(ui,library){
  const window={widget:{}},prefs={}
  for(const k of ['closeToTray','notify','downloadNotify','rssNotify'])
    if(typeof ui[k]==='boolean')window[k]=ui[k]
  for(const k of ['visible','alwaysOnTop'])
    if(typeof ui.widget?.[k]==='boolean')window.widget[k]=ui.widget[k]
  const opacity=ui.widget?.opacity
  if(Number.isFinite(opacity)&&opacity>=.25&&opacity<=1)window.widget.opacity=opacity
  for(const [k,v] of Object.entries(library||{})){
    if(typeof v!=='string'||(!['autoSync','localBindings','historyStart','defaultVersions','resourceFilters','viewFilters'].includes(k)&&!k.startsWith('seen:')))continue
    prefs[k]=v
  }
  return {window,library:prefs}
}
function bundle(data,ui,prefs){
  const settings={...data.settings}
  delete settings.downloads
  return {...data,settings,backupVersion:1,preferences:preferences(ui,prefs)}
}
function restore(input,ui,{dataStore,uiStore,prefStore}){
  if(!Array.isArray(input?.tasks)||input.tasks.some(t=>typeof t?.title!=='string'))throw Error('番剧记录格式异常')
  const old=dataStore.read()||{}
  const settings={...(input.settings??old.settings)}
  delete settings.downloads
  if(old.settings?.downloads)settings.downloads=old.settings.downloads
  const data={tasks:input.tasks,settings}
  if(!input.preferences){
    dataStore.write(data,{forceBackup:true})
    return ui
  }
  const p=input.preferences
  if(input.backupVersion!==1||!p.window||!p.library)throw Error('不支持的备份格式')
  const clean=preferences(p.window,p.library)
  for(const key of ['localBindings','defaultVersions']){
    const rows=JSON.parse(clean.library[key]??'[]')
    if(!Array.isArray(rows)||rows.some(x=>!Array.isArray(x)||x.length!==2))throw Error('本地库关联格式异常')
  }
  const next={...ui,...clean.window,widget:{...ui.widget,...clean.window.widget}}
  // Save the original set before changing any file.
  dataStore.snapshot(true)
  const undo=[]
  try{
    for(const [store,value] of [[prefStore,clean.library],[uiStore,next],[dataStore,data]]){
      const before=fs.existsSync(store.file)?fs.readFileSync(store.file):null
      store.write(value,{skipSnapshot:true})
      undo.push(()=>before===null?fs.unlinkSync(store.file):fs.writeFileSync(store.file,before))
    }
  }catch(err){
    for(const revert of undo.reverse())revert()
    throw err
  }
  return next
}
module.exports={bundle,restore}
