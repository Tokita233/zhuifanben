// Loaded by the native host before the application's own scripts.
const host=window.chrome.webview
const pending=new Map(), listeners=new Map()
// A reload after restoring a backup can leave replies from the previous page in flight.
const pageId=crypto.randomUUID()
let next=0,prefs=null
host.addEventListener('message',({data})=>{
  if(data.type==='event'){
    for(const callback of listeners.get(data.channel)||[])callback(null,data.value)
  }else if(data.type==='reply'){
    if('prefs' in data)prefs=data.prefs
    const p=pending.get(data.id)
    if(!p)return
    pending.delete(data.id)
    if(data.error)p.reject(Error(data.error))
    else p.resolve(data.value)
  }
})
const ipcRenderer={
  on(name,cb){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push(cb)},
  invoke(channel,...args){
    const id=pageId+":"+(++next)
    return new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject})
      host.postMessage({channel,args,id})
    })
  },
  send(channel,...args){host.postMessage({channel,args})},
  sendSync(channel,value){
    if(value===undefined)return prefs
    prefs=value
    return this.invoke(channel,value).catch(()=>false)
  }
}
const contextBridge={exposeInMainWorld:(key,value)=>Object.defineProperty(window,key,{value:Object.freeze(value)})}
const process={platform:'win32'}
if(location.pathname.endsWith('widget.html')){
  window.addEventListener('mousedown',e=>{
    if(e.button===0&&e.target.closest('.hd')&&!e.target.closest('.r,button'))host.postMessage({channel:'drag'})
  })
}
