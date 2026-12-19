const fs=require('fs')
const path=require('path')
const crypto=require('crypto')

function backup(root,dir){
  const source=path.join(dir,'source-backups')
  fs.mkdirSync(source,{recursive:true})
  const digest=crypto.createHash('sha256')
  for(const file of fs.readdirSync(root,{recursive:true}).sort()){
    const f=path.join(root,file)
    if(fs.statSync(f).isFile())digest.update(file).update(fs.readFileSync(f))
  }
  const name=require('../package.json').version+'-'+digest.digest('hex').slice(0,12)
  const target=path.join(source,name)
  if(!fs.existsSync(target)){
    const staging=fs.mkdtempSync(path.join(source,'.staging-'))
    fs.cpSync(root,staging,{recursive:true})
    fs.renameSync(staging,target)
  }
  for(const file of ['todos.json','ui-state.json','library-settings.json']){
    const current=path.join(dir,file)
    const dest=path.join(dir,'before-upgrade',name,file)
    if(fs.existsSync(current)&&!fs.existsSync(dest)){
      fs.mkdirSync(path.dirname(dest),{recursive:true})
      fs.copyFileSync(current,dest,fs.constants.COPYFILE_EXCL)
    }
  }
}
module.exports=backup
