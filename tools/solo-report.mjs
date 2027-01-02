import {readFile,writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const out=path.resolve(process.argv[2])
const json=async file=>JSON.parse(await readFile(file,'utf8'))
const {rows,comparisons}=await json(path.join(out,'core.json'))
const {manifest,results}=await json(path.join(out,'view.json'))
const web=await json(path.join(out,'window.json'))
const desktop=process.argv[3]?await json(path.join(process.argv[3],'window.json')):null
const live=process.argv[4]?await json(path.join(process.argv[4],'field.json')):null
const catalog=await json('content/catalog.json')
const ids=rows.map(a=>a.id)
assert.ok(rows.length>0)
assert.deepEqual(manifest.cast.map(a=>a.id),ids)
assert.deepEqual(results.map(a=>a.id),ids)
assert.equal(comparisons.length,Object.keys(catalog.sizes).length*2)
assert.ok(comparisons.every(q=>q.cast===ids.length))
assert.ok(web.web)
for(const c of [web,desktop].filter(Boolean)){
  assert.deepEqual(c.results.map(q=>q.id),ids)
  assert.deepEqual(c.external,[]);assert.deepEqual(c.errors,[])
  assert.deepEqual(c.hashes,web.hashes)
  for(const r of c.results){
    assert.equal(r.commands,Object.keys(manifest.motions).length)
    assert.equal(r.clothes,Object.keys(manifest.outfits).length)
    assert.equal(r.cues,manifest.cues.length)
  }
}
if(desktop)assert.ok(desktop.offline&&desktop.direct&&desktop.binary&&!desktop.web)
if(live){
  assert(desktop&&live.binary&&live.offline)
  assert.equal(live.binary.asar,desktop.binary.asar)
  assert.deepEqual(live.rows.map(r=>r.id),ids)
  assert.equal(live.seed,'FOG-01')
  assert.equal(live.size,'medium')
}
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const count=n=>n.toLocaleString('en-US')
const total=fn=>count(results.reduce((a,b)=>a+fn(b),0))
const n=rows.length,first=rows[0],heading='雾潮守灯人 · 单人 Debug 角色验收'
const clips=manifest.cues.map(([k,name])=>{
  const wav=results[0].audio.samples[k]
  assert.ok(wav?.startsWith('UklGR'))
  return `<label>${esc(name)}<audio preload="none" controls src="data:audio/wav;base64,${wav}"></audio></label>`
}).join('')
const sections=[]
for(const [i,r] of rows.entries()){
  const {frames:f,audio:a}=results[i]
  assert.deepEqual(f.issues,[]);assert.equal(f.empty+f.still+f.clipped+f.badMount,0)
  assert.equal(a.routed,manifest.cues.length);assert.ok(r.save.retry)
  const sheet=(await readFile(path.join(out,'sheets',r.id+'.png'))).toString('base64')
  const metrics=manifest.cues.map(([k,name])=>{
    const s=a.metrics[k]
    assert.ok(s.peak>0&&s.peak<1&&s.rms>0)
    return `<tr><td>${esc(name)}</td><td>${s.duration.toFixed(3)} s</td><td>${s.peak.toFixed(4)}</td><td>${s.rms.toFixed(5)}</td></tr>`
  }).join('')
  let evidence=''
  if(live){
    const row=live.rows[i]
    assert.equal(row.name,r.name)
    assert.deepEqual([row.wood,row.trees,row.hatchet,row.spear,row.hit],[1,1,23,30,false])
    assert.deepEqual([row.errors,row.external],[[],[]])
    const labels={blocked:'空手攻击被拦截',impact:'首次落斧与树干反馈',rotated:'旋转镜头后向右挥斧',sample:'F3 读取现场朝向与木击声',land:'倒木落地，干柴入背架',miss:'潮叉挥空，耐久未扣'}
    const pages=[]
    for(const [key,label] of Object.entries(labels)){
      const jpg=(await readFile(path.join(process.argv[4],r.id+'-'+key+'.jpg'))).toString('base64')
      const at=row.frames[key]?.tick
      pages.push(`<figure><figcaption>${label}${at?'　·　模拟步 '+at:''}</figcaption><img loading="lazy" width="1440" height="810" alt="${esc(r.name)} · ${label}" src="data:image/jpeg;base64,${jpg}"></figure>`)
    }
    evidence=`<p>Windows 实机　·　干柴 +${row.wood} 捆　·　斧头耐久 24 → ${row.hatchet}　·　潮叉挥空 30 → ${row.spear}</p><details class="field"><summary>查看 6 张现场截图</summary>${pages.join('')}</details>`
  }
  sections.push(`<details class="role" id="${esc(r.id)}">
    <summary><span>${String(i+1).padStart(2,'0')}</span><strong>${esc(r.name)}</strong><span>${esc(r.role)}</span><span>${r.hp}</span><span>${r.fitness} / ${r.mind}</span><span>${r.limit/1000} kg</span><span>${r.chop} s</span><b>通过</b></summary>
    <article><p class="compact">生命 ${r.hp}　·　体能 ${r.fitness}　·　心智 ${r.mind}　·　同伴搬运上限 ${r.limit/1000} kg　·　砍树 ${r.chop} 秒</p><p>开局负重 ${(r.grams/1000).toFixed(2)} kg　·　${r.sessions} 个行为场景　·　${count(f.count)} 帧　·　${a.routed} 个音效　·　晨档重试通过</p>
    <p>${r.strikes.map(w=>catalog.weapons[w.id].name+'伤害 '+w.damage+'，前摇 '+w.windup+' 秒，后摇 '+w.recovery+' 秒').join('。')}。</p>
    ${r.party?`<p>普通旅程与单人对照　·　砍树 ${r.party.steps} 个模拟步采样，${r.party.cues} 次发声事件逐项一致。普通旅程模拟中，${esc(r.name)}救起${esc(r.party.patient)}，消耗一卷苔布，伤者恢复至 ${r.party.hp} 生命。</p>`:''}
    ${evidence}
    <h3>动作分解图</h3><p>每行展示一个动作的一组代表帧。全量检查覆盖左右两个方向和全部预览装束。</p>
    <img loading="lazy" width="1018" height="${116*Object.keys(manifest.motions).length}" alt="${esc(r.name)}逐帧动作图" src="data:image/png;base64,${sheet}">
    <details class="audio"><summary>展开音效测量</summary><table><thead><tr><th>音效</th><th>尾音位置</th><th>峰值</th><th>均方根</th></tr></thead><tbody>${metrics}</tbody></table></details>
    </article></details>`)
}
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${heading}</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f0e7;color:#183735;font:16px/1.7 "Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
header{background:#112f32;color:#fcf4db;border-top:5px solid #ca9551}main,header>div{max-width:1110px;margin:auto;padding:34px 4%}
h1,h2,h3,p{margin:.5em 0}h1,h2{font-family:"STZhongsong","SimSun",serif}h1{font-size:clamp(24px,3vw,40px)}small{color:#e3bc7d;letter-spacing:.1em}
header section{display:flex;gap:1em;margin:1.5em 0 .25em;flex-wrap:wrap}section>div{display:grid;min-width:20%;flex:1;color:#c2d4cc}
section b{font:600 clamp(22px,3vw,36px)/1.3 Georgia;color:#f4ce8f}p{color:#435d58}header p{color:#d1dfd8}main{padding-top:20px}
.cols,.role>summary{display:grid;align-items:center;grid-template-columns:5% 20% 16% 9% 16% 12% 12% 10%;gap:0}
.cols{font-size:.88em;color:#687267;border-bottom:2px solid #917955;padding:12px}.role>summary{cursor:pointer;padding:11px 12px;border-bottom:1px solid #cfc8b7}
.role>summary:hover,.role[open]>summary{background:#e1e9df}.role>summary>b{color:#17714f}.role>summary>b::after{content:' ＋'}.role[open]>summary>b::after{content:' −'}
article{padding:1em;background:#fffaf0;border-bottom:1px solid #b9b39f}img{width:100%;height:auto}h2{margin-top:1.3em}table{border-collapse:collapse;width:100%;text-align:left}
td,th{border-bottom:1px solid #ccc4b1;padding:5px}.audio summary{cursor:pointer;color:#155a50;padding:.5rem 0}footer{border-top:2px solid #b9ae95;margin-top:2rem;padding-top:1rem;font-size:.82rem;overflow-wrap:anywhere}
.clips{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(285px,100%),1fr));margin:1rem 0}.clips audio{display:block;width:100%}.samples summary{cursor:pointer;font-weight:bold;font-size:1.1em;color:#176656}.samples{margin-top:1.6rem}
.compact{display:none}.field summary{cursor:pointer;font-weight:bold;color:#155a50;background:#e1e9df;padding:.5em .8em}.field figure{margin:1em 0}.field figcaption{font-size:.92em;padding:.35em 0}summary:focus-visible{outline:3px solid #a56c2f}
@media(max-width:730px){.compact{display:block}.cols,.role>summary{grid-template-columns:10% 42% 26% 22%;padding-inline:4px}.cols span:nth-child(n+4):nth-child(-n+7),.role>summary span:nth-child(n+4){display:none}section>div{min-width:40%}article{padding:.6rem}table{font-size:.84em}}
</style><header><div><small>FOGTIDE　/　SOLO DEBUG　·　${esc(path.basename(out))}</small><h1>单人角色验收</h1>
<p>${desktop?'Windows x64 离线客户端与浏览器预览均已通过。':'浏览器预览与模拟器已通过。'}每个旅程只生成所选角色，本地模型关闭。</p>
<section><div><b>${n} / ${n}</b>可选角色</div><div><b>${n*comparisons.length}</b>开局组合</div><div><b>${total(r=>r.frames.count)}</b>动画采样帧</div><div><b>${total(r=>r.audio.routed)}</b>音效渲染</div></section></div></header>
<main><h2>逐角色结果</h2><p>点击角色行查看对应的动作图、战斗数值和音效测量。体能和心智取自角色表，玩家按格位收纳，搬运上限仅在作为同伴时适用，砍树为手持片石斧砍倒一棵树的耗时。</p>
<div class="cols"><span>序</span><span>角色</span><span>职业</span><span>生命</span><span>体能 / 心智</span><span>同伴搬运</span><span>砍树</span><b>结果</b></div>
${sections.join('\n')}
<details class="samples"><summary>试听 ${manifest.cues.length} 个共用音效</summary><p>取自第一个角色的离线实测波形，保留原始声道和音量。每个角色均独立验证。</p><div class="clips">${clips}</div></details>
<h2>怎样验证</h2><p><b>开局与存档</b>　按三种海岸和两种时间逐一比对正常模式的地形、资源、设施及生态。独立检查标题切换、模型停用、跨模式读档拒绝、倒地、死亡和晨档重开。</p>
<p><b>行为与数值</b>　逐人执行 ${first.inputs.length} 类输入和 ${first.verbs.length} 项物品及场景操作，覆盖 ${first.resources.length} 种资源点、${first.recipes} 项配方、${first.gear} 件装备、潮叉与碎岩锤两种攻击和空手拦截、${first.enemies.length} 种敌兽攻击和四季影响。测试脚本会准备位置、材料、时刻和攻击条件，正式客户端没有这些测试指令。</p>
<p><b>动画</b>　${Object.keys(manifest.motions).length} 项动作，${Object.keys(manifest.poses).length} 套基础姿态，左右两个方向，${Object.keys(manifest.outfits).length} 种预览装束。检查空帧、裁边、整组静止、火把与腰灯挂点。施救时腾出双手。</p>
<p><b>音效</b>　检查 ${manifest.cues.length} 个共用音效的触发条件、静音、后台禁音、音量为零、波形和峰值。以 24 kHz 双声道离线渲染两秒，尾音位置取高于 0.00001 的末次采样。结果不评价音色或设备听感。</p>
${live?`<p><b>实机复核</b>　Windows x64 离线运行。中型海岸 FOG-01，使用独立临时存档，将片石斧和潮叉放入快捷格 9 和 0，其余属性与外观按人保留。键鼠操作并读取 F2、F3 和保存后的世界数据。${live.muted?'客户端输出静音，通过事件记录与离线波形核验声音。':''}</p>`:''}
<p><b>边界</b>　单人场景没有同伴，交谈、赠物、代人治疗与救援应当被拒绝。施救、获救起身与委托卸货在单人模式仅预览动画。程序不评价设备听感与动作自然度。</p>
<footer>渲染脚本 SHA-256　${web.hashes.renderer}<br>模拟脚本 SHA-256　${web.hashes.simulation}${desktop?'<br>Windows 应用包 SHA-256　'+desktop.binary.asar:''}</footer>
</main></html>`
await writeFile(path.join(out,'index.html'),html)
console.log('Verified solo report',rows.length,'rows',desktop?'desktop + web':'web')
