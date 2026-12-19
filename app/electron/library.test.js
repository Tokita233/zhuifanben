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

