/**
 * Offline reader for the three release documents. No Markdown parser, network
 * or file access at runtime. The isolated compiler dependency is not a game dep:
 * npm install --prefix build/reader --ignore-scripts --no-save marked@17.0.5
 * node tools/fieldbook.mjs --check
 * The inputs are the project's own reviewed Markdown, never player messages.
 */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const req=createRequire(path.join(root,'build/reader/package.json'))
const md=req('marked')
const read=f=>readFileSync(path.join(root,f),'utf8')
const version=JSON.parse(read('package.json')).version
const inputs=['docs/Implementation.md','docs/QA.md','OpenGame/README.md',
  'docs/qa/season.json','docs/qa/measurements.json','docs/fieldbook.css','docs/fieldbook.js']
const sources=inputs.map(read)
const signature=createHash('sha256').update(sources.join('\0')).digest('hex')
const season=JSON.parse(sources[3])
const measures=JSON.parse(sources[4])
assert.deepEqual(season.inputs,measures.inputs)
const historical=version==='0.7.0'&&measures.version==='0.6.0'
if(!historical)assert.equal(version,measures.version)
const label=historical?'0.6.0 历史记录 · ':''
assert.equal(season.outcome,'target dawn')
assert.equal(season.nights,28)
assert.equal(season.days.length,29)
assert(season.resumed.t>season.saved.t)
const pad=n=>String(n).padStart(2,'0')
const groups=[['impl','实现索引'],['qa','实测记录'],['studio','OpenGame 部署']]
const labels=['回青','旱雷','锈雨','封潮']
const sampleTable=season.days.map((d,i)=>{
  assert.equal(d.day,i+1)
  assert(d.t>=d.dawnTick&&d.t<(i+1)*9600&&d.hp>=0&&d.food>=0&&d.food<=100&&d.living<=19)
  const sec=Math.floor((d.t%9600)/20)
  return `<tr><th scope="row">${d.day}</th><td>${labels[Math.floor(i/7)%4]}季</td><td>${pad(Math.floor(sec/60))}:${pad(sec%60)}</td><td>${d.t}</td><td>${d.living}</td><td>${d.kept}</td><td>${d.food}</td><td>${d.mb}</td><td>${d.bytes}</td></tr>`
}).join('\n')
const bars=season.days.map((d,i)=>
  `<rect x="${20*i+3}" y="${(100-d.food).toFixed(1)}" width="14" height="${d.food}" class="bar"/>`).join('')
const journal=`<figure id="diary">
<figcaption><span>${label}实机观测　/　中型 · FOG-01</span><strong>守营的这二十八夜</strong></figcaption>
<p>这次只在出发时按了一次 T。选一天，查看当日首次读到的存档。开局是 05:00，之后的读数可能晚于日出几秒。柱高表示老汀当时的饱食值，满值为 100，并非全天均值。</p>
<div class="explorer" hidden>
<div class="stamp"><b id="day"></b><span id="moment"></span></div>
<dl id="numbers"><div><dt>饱食</dt><dd></dd></div><div><dt>幸存人数</dt><dd></dd></div><div><dt>守住的夜</dt><dd></dd></div><div><dt>工作集 MiB</dt><dd></dd></div></dl>
<svg aria-hidden="true" id="bars" viewBox="0 0 580 100" preserveAspectRatio="none"><path d="M0 .5H580 M0 50H580 M0 99.5H580"/>${bars}</svg>
<label for="pick" class="sr">选择第几日查看读数</label>
<input type="range" id="pick" min="1" max="29" value="29" step="1">
<div class="days"><span>第 1 日</span><span>8</span><span>15</span><span>22</span><span>29 日</span></div>
<div class="switches"><button type="button" id="previous">← 前一日</button><span>拖动或按方向键</span><button type="button" id="next">后一日 →</button></div>
</div>
<details><summary>展开全部 29 次日首读数</summary><div class="wide" tabindex="0" role="region" aria-label="日首读数">
<table id="daily"><thead><tr><th>日</th><th>季节</th><th>时刻</th><th>逻辑步</th><th>在世</th><th>守住</th><th>饱食</th><th>内存 MiB</th><th>存档 B</th></tr></thead><tbody>
${sampleTable}
</tbody></table></div></details><p class="fine">人数包括老汀。工作集是各进程采样之和，包含共享页。<a href="qa/season.json">查原始记录</a></p>
</figure>`
const maps={small:'小',medium:'中',large:'大'}
const locations={camp:'营地',ford:'浅滩',forest:'北林'}
const results=measures.regional.results
assert.equal(results.length,18)
const terrain=`<details class="regions"><summary>${label}逐场查看 18 组实图测量</summary>
<p>帧间隔、接管与逻辑步都用毫秒。每场接管只记录 ${results[0].takeover.n} 次，不能把单个地点的最大值当作普遍上界。</p>
<div class="wide" tabindex="0" role="region" aria-label="十八个实图场景测量">
<table><thead><tr><th>场景</th><th>站位</th><th>帧数</th><th>fps</th><th>帧 P95</th><th>最慢帧</th><th>最慢接管</th><th>逻辑 P95</th></tr></thead>
<tbody>${results.map(t=>{
  assert(maps[t.size]&&locations[t.site]&&t.takeover.n===results[0].takeover.n)
  return `<tr><th scope="row">${maps[t.size]} · ${locations[t.site]}</th><td>${t.arrival?'聚集':'自然'}</td><td>${t.frame.n}</td><td>${t.frame.fps}</td><td>${t.frame.p95}</td><td>${t.frame.max}</td><td>${t.takeover.max}</td><td>${t.tick.p95}</td></tr>`
}).join('\n')}</tbody></table>
</div></details>`
const anchors={'QA.md':'#qa','Implementation.md':'#impl','../OpenGame/README.md':'#studio',
  '../DesignPlan/FOGTIDE_技术详细设计.md':'../DesignPlan/FOGTIDE_技术详细设计.md'}
function rebase(tag,raw,from){
  // Markdown links are relative to the source file, not the new book.
  const u=decodeURI(raw)
  if(/^https:\/\//.test(u))return tag+raw+'"'
  assert(!/[:\\]/.test(u))
  const target=path.posix.relative('docs',path.posix.join(path.posix.dirname(from),u))
  return tag+encodeURI(anchors[target]||target)+'"'
}
let nav='',main=''
const options=['<option value="top">返回页首</option>']
for(const [i,[slug,name]] of groups.entries()){
  let html=md.marked.parse(sources[i],{gfm:true,async:false})
  assert(!/<(script|object|form|style|iframe)\b|\son\w+=/i.test(html))
  const title=html.match(/^<h1>.+?<\/h1>/)
  assert(title&&html.includes('<h2>'))
  let n=0
  const sections=[]
  html=html.slice(title[0].length)
    .replace(/(href="|src=")([^"]+)"/g,(_,tag,url)=>rebase(tag,url,inputs[i]))
    .replace(/<h1>(.+?)<\/h1>/g,'<h3>$1</h3>')
    .replace(/<img ([^>]+)>/g,'<img loading="lazy" $1>')
    .replace(/<table>([\s\S]*?)<\/table>/g,(_,table)=>{
      const photos=table.includes('<img ')
      const count=(table.match(/<th(?:\s|>)/g)||[]).length
      const c=photos?'photos':count>=4?'numeric':'textual'
      const first=table.match(/<th[^>]*>([^<]+)<\/th>/)?.[1]||'数据'
      return `<div class="wide ${c}" role="region" aria-label="${first}对照表" tabindex="0"><table>${table}</table></div>`
    })
    .replace(/<h2>(?:\d+\. )?(.+?)<\/h2>/g,(_,sub)=>{
      const id=slug+'-'+(++n)
      sections.push([id,sub])
      return `<h3 id="${id}"><small>${pad(n)}</small>${sub}</h3>`
    })
  if(slug==='qa'){
    assert(html.includes('id="qa-4"')&&html.includes('<strong>合成人群'))
    html=html.replace('<h3 id="qa-4"',journal+'\n<h3 id="qa-4"')
             .replace('<p><strong>合成人群',terrain+'\n<p><strong>合成人群')
    sections.splice(3,0,['diary','逐日读数'])
  }
  nav+=`<a class="major" href="#${slug}">${pad(i+1)}　${name}</a>`
  options.push(`<option value="${slug}">${name}</option>`)
  for(const [id,label] of sections){
    nav+=`<a href="#${id}">${label}</a>`
    options.push(`<option value="${id}">　${label}</option>`)
  }
  main+=`<article aria-labelledby="${slug}"><h2 id="${slug}"><small>${pad(i+1)} / 03</small>${name}</h2>${html}
  <div class="end"><a href="${path.posix.relative('docs',inputs[i])}">Markdown 原稿 ↗</a><a href="#top">返回页首 ↑</a></div></article>\n`
}
const result=`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="fogtide-source-sha256" content="${signature}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; script-src 'self' file:; style-src 'self' file:; base-uri 'none'; form-action 'none'">
<title>雾潮守灯人 · 实现与验收手记 ${version}</title>
<link rel="stylesheet" href="fieldbook.css">
<script src="fieldbook.js" defer></script>
</head>
<body id="top">
<header><div class="bound">
<nav><a href="../打开这里.html">← 试玩与设计目录</a><a href="../DesignPlan/FOGTIDE_首夜视听与技术设计.html">首夜设计</a><a href="guide.html">守灯手册</a></nav>
<div class="lead"><div><div class="eyebrow">FOGTIDE　 /　WINDOWS x64　 ·　 ${version}</div>
<h1>实现与验收手记</h1>
<p>首夜与同伴的新版结果见实测记录。逐日读数与十八组场景图表来自 ${measures.version}。</p>
<div class="shortcuts"><a href="#impl">实现索引</a><a href="#qa">实测记录</a><a href="#diary">逐日读数</a><a href="#studio">本机工作室</a></div></div>
<a href="images/shore.jpg"><img src="images/shore.jpg" alt="盐脊营地 · Windows 实机原图"></a></div>
</div></header>
<div class="jump" hidden><label for="go">跳至</label><select id="go">${options.join('')}</select></div>
<div class="bound layout">
<aside><nav aria-label="手记章节">${nav}</nav></aside>
<main>${main}</main>
</div>
<footer><div class="bound">雾潮守灯人 · ${version}　 /　 单机试玩　　<a href="../打开这里.html">返回设计目录 ↑</a></div></footer>
</body>
</html>
`
assert(!result.includes('@@'))
const dest='docs/fieldbook.html'
const opt=process.argv[2]
assert(process.argv.length<=3&&[undefined,'--check','--update'].includes(opt))
if(opt==='--check')assert(read(dest)===result,'Reader no longer matches original reports')
else writeFileSync(path.join(root,dest),result,{flag:opt==='--update'?'w':'wx'})
console.log(opt==='--check'?'Verified':'Rendered',dest,Buffer.byteLength(result),'bytes',signature)
