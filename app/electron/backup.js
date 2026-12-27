const fs=require('fs')
const path=require('path')
const crypto=require('crypto')

const KEEP_FOLDERS=5
const SKIP_DIRS=new Set(['node_modules','.git'])

async function collectFiles(rootDir,rel=''){
  const current=rel?path.join(rootDir,rel):rootDir
  const entries=await fs.promises.readdir(current,{withFileTypes:true})
  const out=[]
  for(const e of entries){
    if(e.isSymbolicLink())continue
    const next=rel?path.join(rel,e.name):e.name
    if(e.isDirectory()){
      if(SKIP_DIRS.has(e.name))continue
      out.push(...await collectFiles(rootDir,next))
    }else if(e.isFile()){
      out.push(next)
    }
  }
  return out
}

async function trimFolders(parentDir,keep=KEEP_FOLDERS){
  try{
    const entries=await fs.promises.readdir(parentDir,{withFileTypes:true})
    const dirs=[]
    for(const e of entries){
      if(!e.isDirectory()||e.name.startsWith('.staging-'))continue
      const full=path.join(parentDir,e.name)
      try{
        const st=await fs.promises.stat(full)
        dirs.push({full,mtime:st.mtimeMs})
      }catch{}
    }
    dirs.sort((a,b)=>b.mtime-a.mtime)
    for(const old of dirs.slice(keep)){
      await fs.promises.rm(old.full,{recursive:true,force:true}).catch(()=>{})
    }
  }catch{}
}

async function readVersion(root){
  try{
    const pkg=JSON.parse(await fs.promises.readFile(path.join(root,'package.json'),'utf8'))
    if(pkg&&pkg.version)return String(pkg.version)
  }catch{}
  try{return String(require('../package.json').version||'0.0.0')}catch{return '0.0.0'}
}

async function runBackup(root,dir){
  const source=path.join(dir,'source-backups')
  await fs.promises.mkdir(source,{recursive:true})
  const files=(await collectFiles(root)).sort()
  const digest=crypto.createHash('sha256')
  for(const file of files){
    const f=path.join(root,file)
    try{
      const buf=await fs.promises.readFile(f)
      digest.update(file).update(buf)
    }catch{}
  }
  const version=await readVersion(root)
  const name=version+'-'+digest.digest('hex').slice(0,12)
  const target=path.join(source,name)
  const exists=await fs.promises.access(target).then(()=>true,()=>false)
  if(!exists){
    const staging=await fs.promises.mkdtemp(path.join(source,'.staging-'))
    try{
      await fs.promises.cp(root,staging,{
        recursive:true,
        filter:(src)=>{
          const rel=path.relative(root,src)
          if(!rel)return true
          return !rel.split(/[\\/]/).some(seg=>SKIP_DIRS.has(seg))
        }
      })
      await fs.promises.rename(staging,target)
    }catch(err){
      await fs.promises.rm(staging,{recursive:true,force:true}).catch(()=>{})
      if(err?.code!=='EEXIST'&&err?.code!=='ENOTEMPTY')throw err
    }
  }
  const upgradeRoot=path.join(dir,'before-upgrade')
  for(const file of ['todos.json','ui-state.json','library-settings.json']){
    const current=path.join(dir,file)
    const dest=path.join(upgradeRoot,name,file)
    const hasCurrent=await fs.promises.access(current).then(()=>true,()=>false)
    const hasDest=await fs.promises.access(dest).then(()=>true,()=>false)
    if(hasCurrent&&!hasDest){
      await fs.promises.mkdir(path.dirname(dest),{recursive:true})
      await fs.promises.copyFile(current,dest,fs.constants.COPYFILE_EXCL).catch(err=>{
        if(err?.code!=='EEXIST')throw err
      })
    }
  }
  await Promise.all([trimFolders(source,KEEP_FOLDERS),trimFolders(upgradeRoot,KEEP_FOLDERS)])
}

function backup(root,dir){
  setImmediate(()=>{
    runBackup(root,dir).catch(err=>{
      console.warn('源码备份跳过',err?.message||err)
    })
  })
}
backup.runBackup=runBackup
backup.trimFolders=trimFolders
module.exports=backup
