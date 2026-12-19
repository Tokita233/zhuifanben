// Normalize v1 info hashes before comparing RSS, index results and qB.
function magnetHash(value){
  if(typeof value!=='string'||value.length>16384||!/^magnet:\?/i.test(value)||/[\r\n\0]/.test(value))return ''
  const ids=new URLSearchParams(value.slice(8)).getAll('xt')
  if(ids.length!==1||!/^urn:btih:/i.test(ids[0]))return ''
  const id=ids[0].slice(9)
  if(/^[a-f0-9]{40}$/i.test(id))return id.toLowerCase()
  if(!/^[a-z2-7]{32}$/i.test(id))return ''
  const bits=Array.from(id.toUpperCase(),c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('')
  return bits.match(/..../g).map(b=>parseInt(b,2).toString(16)).join('')
}
if(typeof module!=='undefined')module.exports=magnetHash
