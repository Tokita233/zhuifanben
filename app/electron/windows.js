// One private stdin/stdout pipe to the WPF host. No listening network port.
const {EventEmitter}=require('node:events')
const readline=require('node:readline')
const fs=require('node:fs')
const path=require('node:path')
const env=process.env
const windows=new Map(), handles=new Map()
const notify=new Map()
let seq=0,tray,displays=JSON.parse(env.ZFB_SCREENS),login=env.ZFB_LOGIN==='1'
function post(type,data={}){process.stdout.write(JSON.stringify({type,...data})+'\n')}
const requests=new Map()
function requestFull(type,fields,timeoutMs=10000){
  const token=++seq
  return new Promise(resolve=>{
    let timer=null
    if(timeoutMs>0){
      timer=setTimeout(()=>{requests.delete(token);resolve({value:undefined,error:'Windows 未及时响应，请重试。'})},timeoutMs)
    }
    requests.set(token,res=>{
      if(timer)clearTimeout(timer)
      resolve({value:res?.value,error:res?.error||''})
    })
    post(type,{...(fields&&typeof fields==='object'?fields:{}),token})
  })
}
function request(type,fields){
  return requestFull(type,fields,10000).then(res=>res.error||'')
}
const app=Object.assign(new EventEmitter(),{
  setAppUserModelId(){},disableHardwareAcceleration(){},setPath(){},
  getPath:key=>key==='userData'?env.ZFB_LITE_DATA:env.APPDATA,
  requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve(),
  getVersion:()=>require('../package.json').version,
  quit(){app.emit('before-quit');post('quit')},
  setTheme(dark){post('theme',{dark:!!dark})},
  getLoginItemSettings:()=>({openAtLogin:login}),
  async setLoginItemSettings(v){
    const error=await request('login',{login:v.openAtLogin})
    if(error)throw Error(error)
    login=v.openAtLogin
  }
})
const ipcMain=Object.assign(new EventEmitter(),{handle:(name,fn)=>handles.set(name,fn)})
const screen=Object.assign(new EventEmitter(),{getAllDisplays:()=>displays,getPrimaryDisplay:()=>displays[0]})
class BrowserWindow extends EventEmitter{
  constructor(o){
    super()
    this.id=o.frame===false?'widget':'main'
    windows.set(this.id,this)
    const {x,y,width,height}=o
    this.bounds={x,y,width,height}
    this.loading=true
    this.webContents=Object.assign(new EventEmitter(),{
      send:(channel,value)=>this.send('event',{channel,value}),
      isLoading:()=>this.loading
    })
  }
  send(type,fields){post(type,{win:this.id,...fields})}
  loadFile(){this.send('create',{bounds:this.bounds})}
  isDestroyed(){return false}
  isVisible(){return this.visible}
  isMinimized(){return this.min}
  isMaximized(){return this.max}
  getBounds(){return this.bounds}
  getNormalBounds(){return this.bounds}
  setBounds(bounds){this.bounds=bounds;this.send('bounds',{bounds})}
  setAlwaysOnTop(on){this.send('top',{on})}
  restore(){this.min=this.max=false;this.send('restore')}
  maximize(){this.max=true;this.send('maximize')}
  show(){this.visible=true;this.send('show');this.emit('show')}
  showInactive(){this.show()}
  hide(){this.visible=false;this.send('hide')}
  focus(){this.send('focus')}
}
class Tray extends EventEmitter{
  constructor(){super();tray=this}
  setContextMenu(menu){this.menu=menu;post('menu',{menu})}
  setToolTip(text){post('tip',{text})}
  displayBalloon({title,content}){post('notice',{title,body:content,id:0})}
}
class Notification extends EventEmitter{
  static isSupported(){return true}
  constructor(o){super();this.options=o}
  show(){
    const id=++seq
    notify.set(id,this)
    setTimeout(()=>notify.delete(id),300000).unref()
    post('notice',{...this.options,id})
  }
}
const shell={
  openPath(file){return request('folder',{file})},
  showItemInFolder(file){post('reveal',{file})},
  openExternal(url){post('url',{url})}
}
const dialog={
  showErrorBox:(title,body)=>post('error',{title,body}),
  pickFolder:(opts={})=>requestFull('pickFolder',opts,0).then(res=>res.value||''),
  pickFile:(opts={})=>requestFull('pickFile',opts,0).then(res=>res.value||'')
}
function prefs(){
 const event={sender:windows.get('main').webContents}
 ipcMain.emit('library:prefs',event)
 return event.returnValue
}
async function dispatch(m){
 const w=windows.get(m.win)
 switch(m.type){
 case 'result':requests.get(m.token)?.({value:m.value,error:m.error});requests.delete(m.token);break
 case 'ready':w.loading=false;w.webContents.emit('did-finish-load');w.emit('ready-to-show');break
 case 'activate':app.emit('second-instance',null,m.args);break
 case 'tray':tray.emit('click');break
 case 'notice':notify.get(m.id)?.emit('click');notify.delete(m.id);break
 case 'menu':tray.menu[m.index]?.click?.({checked:m.checked});break
 case 'focus':app.emit('browser-window-focus',{},w);break
 case 'screens':displays=m.displays;screen.emit('display-metrics-changed');break
 case 'bounds':
   w.min=m.min;w.max=m.max
   if(!m.min&&!m.max)w.bounds=m.bounds
   w.emit('resize');break
 case 'close':w.emit('close',{preventDefault(){}});break
 case 'exit':app.quit();break
 case 'call':{
   const {id,channel,args=[]}=m.message
   const event={sender:w.webContents}
   try{
     let value
     if(!id && (channel==='library:summary' || channel==='app:setTheme'))ipcMain.emit(channel,event,...args)
     else if(handles.has(channel))value=await handles.get(channel)(event,...args)
     else if(['library:summary','library:watchHistory','library:prefs','app:setTheme'].includes(channel)){
       ipcMain.emit(channel,event,...args)
       value=event.returnValue
       if(channel==='library:prefs'&&value===false)throw Error('本地库设置未保存')
     }else throw Error('未知请求')
     if(id)w.send('reply',{id,value,prefs:channel==='store:load'&&w.id==='main'?prefs():undefined})
   }catch(e){w.send('reply',{id,error:e.message})}
 }
 }
}
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity})
input.on('line',line=>{try{dispatch(JSON.parse(line)).catch(console.error)}catch(e){console.error(e)}})
input.on('close',()=>process.exit(0))
module.exports={app,BrowserWindow,ipcMain,Tray,Notification,screen,shell,dialog,
 Menu:{buildFromTemplate:x=>x},nativeImage:{createFromPath:()=>({isEmpty:()=>false})},
 session:{defaultSession:{setProxy(){}}}}
