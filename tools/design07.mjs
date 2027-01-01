// Print the source chapters and sprite contact sheet without external requests.
import {readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const {marked}=createRequire(import.meta.url)('../build/reader/node_modules/marked')
const read=f=>readFile(f,'utf8')
const design=(await read('DesignPlan/首夜与同伴-视听与交互.md')).split(/^## /m)
const technical=(await read('DesignPlan/FOGTIDE_技术详细设计.md')).split(/^---$/m)[0]
const page=(num,content)=>'<article><header>FOGTIDE　 /　 首夜与同伴 <b>0.7　 •　 '+String(num).padStart(2,'0')+' ／ 04</b></header>'+content+'</article>'
const shot=(name,caption)=>'<figure><img alt="'+caption+'" src="../docs/images/'+name+'"><figcaption>'+caption+'</figcaption></figure>'
const ch=i=>marked.parse('## '+design[i])
const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>雾潮守灯人 · 首夜与同伴 ｜ 视听与技术执行稿</title><style>'+ `
@page{size:A4;margin:0}
*{box-sizing:border-box}body{margin:0;color:#122f35;background:#142e33;font:14px/1.72 "Microsoft YaHei",sans-serif}
article{margin:1rem auto;background:#fffbf1;width:210mm;min-height:297mm;padding:14mm 15mm;break-after:page}
article:last-child{break-after:auto}header{letter-spacing:2px;color:#985224;font-weight:700;border-bottom:2px solid #ad8651;padding-bottom:9px;margin-bottom:18px}
header b{float:right}h1,h2{font-family:SimSun,serif;line-height:1.28}h1{font-size:24px}h2{font-size:22px;margin:19px 0 8px}
p{margin:9px 0}figure{margin:15px 0}img{display:block;width:100%;height:auto}figcaption{padding-top:5px;color:#675739;font-size:12px}
table{width:100%;border-collapse:collapse;line-height:1.48;font-size:13px}
th,td{padding:7px 9px;vertical-align:top;text-align:left}th{background:#173c3f;color:#fff2d9}td{border-bottom:1px solid #cfb895}
td:first-child{font-weight:700;white-space:nowrap;color:#884320}tr:nth-child(even){background:#f4eddc}
a{color:#82501f}article:nth-child(2) img{width:82%;margin:auto}
article:nth-child(2) td{padding:5px 9px}
article:nth-child(4){font-size:13px;line-height:1.54}article:nth-child(4) td{padding:5px 8px}article:nth-child(4) table{font-size:12.5px}
@media print{body{background:white}article{margin:0;height:297mm}*{print-color-adjust:exact}}
@media screen and (max-width:790px){article{width:100%;padding:5vw;min-height:0}table{display:block;overflow:auto}}
`+'</style><body>'+
page(1,marked.parse(design[0])+shot('shore.jpg','05:00　回青季 · 右上十六格潮钟，下沿对应实际背包。')+ch(1))+
page(2,ch(2)+shot('motion07.png','由上至下为行走、砍柴、挥锤、背负、倒地。每行按动作帧数排列。'))+
page(3,ch(3)+shot('night07.jpg','入夜后只在同层光源覆盖处显示地形。灯圈外仍能看清行囊和倒数。')+ch(4))+
page(4,ch(5)+ch(6)+marked.parse(technical.replace(/^# /,'## ')))+'</body></html>'
const base='DesignPlan/FOGTIDE_首夜视听与技术设计'
await writeFile(base+'.html',html)
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
 const p=await browser.newPage({viewport:{width:900,height:1200}})
 await p.goto(pathToFileURL(base+'.html').href)
 await p.emulateMedia({media:'print'})
 const sizes=await p.evaluate(async()=>{
   await document.fonts.ready
   return [...document.querySelectorAll('article')].map(x=>[x.scrollWidth-x.clientWidth,Math.round(x.getBoundingClientRect().bottom-x.lastElementChild.getBoundingClientRect().bottom),[...x.querySelectorAll('img')].every(i=>i.naturalWidth>0)])
 })
 console.log(sizes)
 assert(sizes.every(([over,room,images])=>over===0&&room>23&&images))
 await p.evaluate(()=>{
   const base='https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/blob/main/DesignPlan/'
   for(const a of document.links)a.href=new URL(a.getAttribute('href'),base).href
 })
 await p.pdf({path:base+'.pdf',preferCSSPageSize:true,printBackground:true,tagged:true,outline:true})
}finally{await browser.close()}
