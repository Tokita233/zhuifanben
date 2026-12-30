// Run with node docs/guide/build.mjs [output.html]. The Markdown is the shared source.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import assert from 'node:assert/strict'

const path = name => resolve(import.meta.dirname, name)
const read = name => readFileSync(path(name), 'utf8').replaceAll('\r\n', '\n').trim()
const data = (name, type = 'png') => 'data:image/' + type + ';base64,' + (type === 'svg+xml' ? Buffer.from(readFileSync(path(name),'utf8').replaceAll('\r\n','\n')) : readFileSync(path(name))).toString('base64')
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const inline = s => escape(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((#[a-z0-9]+)\)/g, '<a href="$2">$1</a>')
  .replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')

const md = read('../rss-help.md')
const keywords = new Map(read('keywords.txt').split('\n').map(line => line.split(/ (.*)/)))
const sections = md.split(/<a id="([a-z0-9]+)"><\/a>/)
const ids = sections.filter((_,i) => i%2)
const stepNames = ['准备','找番','订阅','开看']
const steps = ids.slice(0,4)
assert.deepEqual(steps,['b01','b02','b03','b04'])
assert.equal(ids.length, new Set(ids).size)
assert.equal(ids[4],'index')
for (const [,id] of md.matchAll(/\]\(#(\w+)\)/g)) assert(ids.includes(id), id)
for (const [,id] of read('../../README.md').matchAll(/(?:rss-help\.md|zhuifanben-guide\.zin0c\.chatgpt\.site\/)#(\w+)/g)) assert(ids.includes(id), id)

const link = (id, text) => `<a href="#${id}">${escape(text)}</a>`
const shortCuts = {
  b01: {install:'还没安装', c01:'qB 连不上', c02:'在哪填密码'},
  b02: {c04:'搜不到番', c05:'没有 RSS 按钮', a01:'RSS 是什么'},
  b03: {d02:'跳过已看没生效', d03:'预览为 0 条', d05:'误下了一整季'},
  b04: {d01:'订了却没下载', e01:'一直没速度', e02:'找不到文件', e04:'不记进度'}
}

// Percentage bounds in the real screenshots. Keep the complete, unmarked PNG for zoom.
const views = {
  b01: [[0,[[76.2,53.4,20.3,6.6]]]],
  b02: [[0,[[82.3,48.2,16,7.7]]]],
  b03: [[13,[[3,13.4,94,8.5]]],[66,[[5.5,66.6,89,5.8],[5.5,75,31,4.5]]]],
  b04: [[0,[[3,38.6,65,15.5]]]]
}
function picture(line, id) {
  const [,alt,file] = line.match(/^!\[(.*?)\]\((screenshots\/rss-[a-z]+\.png)\)$/)
  const src = data('../'+file)
  const img = `<img src="${src}" alt="${escape(alt)}">`
  const windows = views[id] || [[0,[]]]
  const panels = windows.map(([top,regions]) => {
    const marks = regions.map(([x,y,w,h]) => `<i style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></i>`).join('')
    return `<span class="cut" style="--offset:-${top}%"><span class="surface">${img}${marks}</span></span>`
  }).join('')
  return `<button type="button" class="picture" aria-label="放大查看完整截图，${escape(alt)}">${panels}<span class="zoomHint"><svg><use href="#expand"/></svg>查看大图</span></button>`
}
function render(text, id) {
  return text.trim().split(/\n\n+/).map(chunk => {
    if(chunk.startsWith('![')) return picture(chunk,id)
    if(chunk.startsWith('> ')) return `<aside><span class="dragon"></span><p>${inline(chunk.slice(2))}</p></aside>`
    if(/^(-|1\.) /.test(chunk)) {
      const tag = chunk.startsWith('-') ? 'ul' : 'ol'
      return '<'+tag+'>'+chunk.split('\n').map(line=>'<li>'+inline(line.replace(/^(-|\d+\.) /,''))+'</li>').join('')+'</'+tag+'>'
    }
    assert(!chunk.includes('\n'),id+': '+chunk)
    return '<p>'+inline(chunk)+'</p>'
  }).join('\n')
}

let stepNav='', tutorials='', answers='', directory=''
for(const [i,id] of ids.entries()){
  const text=sections[2*i+2].trim()
  if(id==='index')continue
  const keys=keywords.get(id)
  assert(keys,'Missing keywords for '+id)
  const [,caption,inside]=text.match(/<details>\s*<summary>(.*?)<\/summary>\s*([\s\S]+?)\s*<\/details>/)
  const attr=`id="${id}" data-search="${escape(keys)}" tabindex="-1"`
  if(i<4){
    const [,title,body]=text.match(/^## \d\. (.*?)\n+([\s\S]+?)\n+<details>/)
    const next=i<3 ? link(steps[i+1],'下一步').replace('</a>','<svg><use href="#arrow"/></svg></a>') : link('index','查看常见问题')
    const prev=i>0 ? link(steps[i-1],'上一步') : ''
    stepNav+=`<a href="#${id}"><b>${i+1}</b>${stepNames[i]}</a>`
    tutorials+=`<section ${attr} hidden>
      <div class="lesson">
        <div class="copy"><h1>${escape(title)}</h1>${render(body,id)}</div>
        <div class="visual">${picture(inside,id)}</div>
        <nav class="actions">${prev}${next}</nav>
      </div>
      <div class="help"><span>卡在这一步？</span>${Object.entries(shortCuts[id]).map(([k,s])=>link(k,s)).join('')}</div>
    </section>`
  }else{
    const group=sections[2*i].match(/### (.+)/)?.[1]
    if(group)directory+=(directory?'</div>':'')+'<div class="group"><h2>'+escape(group)+'</h2>'
    directory+=link(id,caption)
    answers+=`<article ${attr} hidden><h1>${escape(caption)}</h1>${render(inside,id)}</article>`
  }
}

const parts={logo:data('../../app/electron/assets/logo.svg','svg+xml'),dragon:data('dragon.png'),
  stepNav,tutorials,directory:directory+'</div>',answers,version:escape(md.split('---\n\n').at(-1))}
const result=read('template.html').replace(/@@(\w+)@@/g,(_,key)=>{assert(parts[key],key);return parts[key]})
for(const [,id] of result.matchAll(/href="#(\w+)"/g))assert(ids.includes(id)||['arrow','expand','search','print'].includes(id),id)
const dest=resolve(process.argv[2]||path('../../release-kit/releases/追番本-RSS与BT零基础图文手册.html'))
mkdirSync(dirname(dest),{recursive:true})
writeFileSync(dest,result)
console.log(steps.length+' steps, '+(ids.length-steps.length-1)+' topics, '+Buffer.byteLength(result)+' bytes, '+dest)
