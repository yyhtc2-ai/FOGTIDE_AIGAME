// Observe real Win32 FileShare behavior. Only open a newly created QA profile.
// No lock is acquired on a user's saves. No pre-existing file is edited by this test.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import path from 'node:path'
import {openGame,opt,flag} from './play.mjs'
import {identify} from './binary-id.mjs'

const exe=opt('exe'),run=opt('run'),legacy=flag('legacy')
assert(process.platform==='win32'&&exe&&!flag('web')&&flag('offline'))
assert(/^[a-zA-Z0-9_-]+$/.test(run))
const inputs=await identify(exe)
const root=path.resolve('build','proof')
await mkdir(root,{recursive:true})
await mkdir(path.join(root,run))
const result={inputs,legacy,attempts:[]}

// FileShare.ReadWrite allows checksum reads but denies replacement of this slot.
// Keep it open for 35ms from the first sight of .pending, or until release.
// No paths in the shell program. End automatically even if the test crashes.
const reader=String.raw`
$ErrorActionPreference='Stop'
$f=[IO.File]::Open($env:FOGTIDE_TEST_SLOT,'Open','Read',[IO.FileShare]::ReadWrite)
try{
  $sw=[Diagnostics.Stopwatch]::StartNew()
  [Console]::WriteLine('held')
  while(![IO.File]::Exists($env:FOGTIDE_TEST_SLOT+'.pending')){
    if($sw.ElapsedMilliseconds -gt 10000){throw 'No pending write'}
    [Threading.Thread]::Sleep(1)
  }
  if($env:FOGTIDE_TEST_HOLD -eq 'short'){[Threading.Thread]::Sleep(35)}
  else{
    while(![IO.File]::Exists($env:FOGTIDE_TEST_RELEASE)){
      if($sw.ElapsedMilliseconds -gt 16000){throw 'No release'}
      [Threading.Thread]::Sleep(3)
    }
  }
}finally{$f.Dispose()}
`
async function hold(file,kind){
  assert(/^([ab])\.json$/.test(path.basename(file)))
  assert(path.dirname(file)===folder)
  const done=path.join(g.out,'release-'+kind)
  const child=spawn(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoLogo','-NonInteractive','-NoProfile','-Command',reader],
    {windowsHide:true,env:{...process.env,FOGTIDE_TEST_SLOT:file,FOGTIDE_TEST_HOLD:kind,FOGTIDE_TEST_RELEASE:done}})
  child.stderr.pipe(process.stderr)
  const ended=once(child,'close')
  const ready=await Promise.race([once(child.stdout,'data'),ended])
  assert.equal(ready[0]?.toString().trim(),'held')
  return async()=>{await writeFile(done,'ok',{flag:'wx'});assert.equal((await ended)[0],0)}
}
const g=await openGame()
const {page,click,wait,shot,profile}=g
const notice=page.locator('#notice')
const disk=path.join(profile,'Voyages')
const digest=b=>createHash('sha256').update(b).digest('hex')
let folder='',ok=false
async function read(){
  const pages=await Promise.all(['a','b'].map(async slot=>{
    const file=path.join(folder,slot+'.json')
    const bytes=await readFile(file),p=JSON.parse(bytes.toString())
    assert.equal(digest(p.rev+':'+p.json),p.checksum)
    assert.equal(p.branch,path.basename(folder))
    return {slot,file,rev:p.rev,tick:p.tick,sha:digest(bytes)}
  }))
  return pages.sort((x,y)=>y.rev-x.rev)
}
async function outcome(){
  await notice.waitFor({state:'visible',timeout:4000})
  const text=await notice.innerText()
  if(text.includes('已保存'))return 'saved'
  if(text.includes('存档失败')&&text.includes('已暂停'))return 'paused'
  throw Error('Unexpected notice: '+text)
}
async function trial(kind,expected){
  await notice.waitFor({state:'hidden',timeout:9500})
  const [current,dest]=await read()
  await assert.rejects(readFile(dest.file+'.pending'),{code:'ENOENT'})
  const release=await hold(dest.file,kind)
  let status
  const t=performance.now()
  try{
    await click('save')
    status=await outcome()
  }finally{await release()}
  const ms=Math.round(performance.now()-t)
  const failed=status==='paused'
  const row={kind,ms,status,before:current.rev,slot:dest.slot}
  console.log(kind,'during read lease:',status,ms,'ms')
  assert.equal(status,expected)
  if(failed){
    const still=await read()
    assert.deepEqual(still,[current,dest],'neither generation may change on failure')
    await wait('.pause.panel')
    row.intact=true
    const temp=JSON.parse(await readFile(dest.file+'.pending','utf8'))
    assert.equal(temp.rev,current.rev+1)
    assert.equal(temp.checksum,digest(temp.rev+':'+temp.json))
    // A legacy Windows error may include an absolute profile path.
    if(!legacy){
      const tip=await notice.innerText()
      assert.match(tip,/被占用或权限不足/)
      assert(!tip.includes(profile)&&!tip.includes('.pending')&&!tip.includes('\\'))
      row.noPath=true
    }
    await shot(kind+'-paused')
    await click('save')
    await notice.filter({hasText:'已保存'}).waitFor()
    row.retried=true
  }
  await assert.rejects(readFile(dest.file+'.pending'),{code:'ENOENT'})
  const [after,other]=await read()
  assert.equal(after.slot,dest.slot);assert.equal(after.rev,current.rev+1)
  assert.deepEqual(other,current)
  await shot(kind+'-saved')
  row.after=after.rev;row.tick=after.tick
  result.attempts.push(row)
}
try{
  await click('new');await click('size:large');await click('tutorial:yes')
  await page.locator('#seed').fill('FOG-01')
  await click('embark');await wait('.goal')
  await g.key('Escape');await wait('.pause.panel')
  const branch=(await readFile(path.join(disk,'latest'),'utf8')).trim()
  assert(/^[a-zA-Z0-9_-]+$/.test(branch))
  folder=path.join(disk,branch)
  await trial('short',legacy?'paused':'saved')
  await trial('long','paused')
  await click('menu');await g.title()
  await click('resume');await wait('.goal')
  await g.key('Escape');await wait('.pause.panel')
  await click('menu');await g.title()
  g.verify();ok=true
} catch(error){
  console.error(await g.text().catch(()=>''))
  throw error
} finally{await g.close(ok)}
assert.deepEqual(await identify(exe),inputs)
await writeFile(path.join(g.out,'lease.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'})
console.log('PASS real shared read; previous pages retained on failure; manual retry and resume')
