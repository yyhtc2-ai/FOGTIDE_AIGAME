const readline=require('node:readline'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process');
const root=path.resolve(process.env.FOG_STUDIO||__dirname),legacy=process.argv.includes('--legacy');
fs.mkdirSync(path.join(root,'logs'),{recursive:true});
const p=spawn(process.execPath,['--experimental-strip-types','mcp.ts'],{cwd:path.join(root,'src'),env:{...process.env,APP_AUTO_UPDATE:'0',APP_BIND_HOST:'127.0.0.1',APP_DATA_DIR:path.join(root,'data'),...(legacy?{OPENDESIGN_MCP_KERNEL:'legacy'}:{})},stdio:['pipe','pipe','pipe'],windowsHide:true});
const pending=new Map();let id=0
function send(x){p.stdin.write(JSON.stringify({jsonrpc:'2.0',...x})+'\n')}
function rpc(method,params={}){return new Promise((resolve,reject)=>{const k=++id;const timer=setTimeout(()=>{pending.delete(k);reject(Error('timeout: '+method))},120000);pending.set(k,r=>{clearTimeout(timer);r.error?reject(new Error(JSON.stringify(r.error).slice(0,500))):resolve(r.result)});send({method,params,id:k})})}
readline.createInterface({input:p.stdout}).on('line',s=>{try{const r=JSON.parse(s);if(r.id!==undefined&&pending.has(r.id)){pending.get(r.id)(r);pending.delete(r.id)}else if(r.method==='ping')send({id:r.id,result:{}})}catch{}});
p.stderr.on('data',s=>fs.appendFileSync(path.join(root,'logs','mcp.stderr.log'),s));
p.on('exit',code=>{for(const cb of pending.values())cb({error:'exited '+code});pending.clear()})
const save=(name,content)=>fs.writeFileSync(path.join(root,'logs',name+'.json'),JSON.stringify(content,null,2))
const call=(name,args)=>rpc('tools/call',{name,arguments:args})
async function main(){
 const hello=await rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:'FOGTIDE-local',version:'0.6.0'}})
 console.log(hello.protocolVersion,hello.serverInfo?.name,hello.serverInfo?.version)
 send({method:"notifications/initialized"})
 const t=await rpc('tools/list');save(legacy?'legacy-tools':'tools',t);
 console.log(t.tools.length,t.tools.map(x=>x.name).filter(x=>!legacy||x.includes('game')).join(' '));
 if(!legacy){const r=await call('opendesign_discover',{target:'workspace'});save('discover',r);console.log('discover workspace',r.isError?'error':'ok',r.content?.length)
 const guide=await rpc('resources/read',{uri:'opendesign://workflow/game/start'});save('guide',guide);console.log('game workflow',guide.contents?.length);
 if(r.isError||!t.tools.length||!guide.contents?.length)process.exitCode=1}
 if(process.argv.includes('--run')){const f=process.argv[process.argv.indexOf('--run')+1];const batch=JSON.parse(fs.readFileSync(f,'utf8'));for(const cmd of batch){const response=await call(cmd.name,cmd.args);if(!/^[\w-]+$/.test(cmd.save))throw Error('bad name');save(cmd.save,response);console.log(cmd.name,response.isError?'error':'ok','logs/'+cmd.save+'.json');if(response.isError){process.exitCode=1;break}}}
}
main().catch(e=>{console.error(String(e).slice(0,500));process.exitCode=1}).finally(()=>{p.stdin.end();setTimeout(()=>p.kill(),1800).unref()})
