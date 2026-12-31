const fs = require('node:fs'),path=require('node:path'),cp=require('node:child_process');
fs.mkdirSync(path.join(__dirname,'logs'),{recursive:true})
process.chdir(path.join(__dirname,'src'))
Object.assign(process.env, {APP_DATA_DIR:path.join(__dirname,'data'),APP_AUTO_UPDATE:'0',HOST:'127.0.0.1',APP_BIND_HOST:'127.0.0.1',PATH:path.dirname(process.execPath)+';'+process.env.PATH})
async function main(){
 const {openPreview}=await import('./src/preview.ts');
 const r=await openPreview(undefined,undefined,{editor:true});
 const url=new URL(r.previewUrl);
 if(!['localhost','127.0.0.1'].includes(url.hostname)||url.protocol!=='http:'||!url.port)throw Error('Not a local preview URL')
 const target=url.origin+'/game',resp=await fetch(target,{redirect:'manual',signal:AbortSignal.timeout(15000)});
 console.log('OpenGame Studio:',target,resp.status);
 if(resp.status>=400)throw Error('Studio did not start. Check the logs in '+__dirname)
 fs.writeFileSync(path.join(__dirname,'logs','local-url.json'),JSON.stringify({url:target,pid:r.pid??null,reused:r.reused??null,version:r.version??null},null,2));
 if(process.argv.includes('--open'))cp.spawn('explorer.exe',[target],{detached:true,stdio:'ignore',windowsHide:true}).unref()
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
