// Testing Engine v1.0.0 — portable local runner; no remote execution or deployment.
import {readFileSync,writeFileSync,realpathSync,appendFileSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const version='1.0.0';
const levels={L1:1,L2:2,L3:3};
const profiles=['unit','browser','all'];
const allowedEnv=['PATH','HOME','USERPROFILE','SYSTEMROOT','WINDIR','TEMP','TMP','TMPDIR','LANG','LC_ALL','CI','PLAYWRIGHT_BROWSERS_PATH','LD_LIBRARY_PATH'];
export function validate(registry){
 if(!registry||registry.version!==1||typeof registry.repo!=='string'||!/^[\w.-]+\/[\w.-]+$/.test(registry.repo)||!Array.isArray(registry.suites)||!registry.suites.length)throw Error('Invalid registry');
 const ids=new Set();
 for(const s of registry.suites){
  if(!s||typeof s.id!=='string'||!/^[a-z0-9-]{1,64}$/.test(s.id)||ids.has(s.id)||!['unit','browser'].includes(s.profile)||!Object.hasOwn(levels,s.level)||!['node-test','script'].includes(s.kind)||typeof s.path!=='string'||!/^[A-Za-z0-9_./-]+\.(cjs|mjs|js)$/.test(s.path)||s.path.split('/').some(x=>!x||x==='.'||x==='..')||!Number.isInteger(s.timeoutSeconds)||s.timeoutSeconds<1||s.timeoutSeconds>300)throw Error('Invalid or duplicate suite');
  ids.add(s.id);
 }
 return registry;
}
export function select(registry,profile='all',level='L3'){
 validate(registry);
 if(!profiles.includes(profile)||!Object.hasOwn(levels,level))throw Error('Invalid profile or level');
 return registry.suites.filter(s=>(profile==='all'||s.profile===profile)&&levels[s.level]<=levels[level]);
}
export function safePath(root,path){
 const base=realpathSync(root), target=realpathSync(resolve(base,path)), rel=relative(base,target);
 if(!rel||isAbsolute(rel)||rel==='..'||rel.startsWith('..'+sep))throw Error('Suite path outside repository');
 return target;
}
export function tapCounts(output){
 const fields={};
 for(const line of output.split(/\r?\n/)){
  const match=/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$/.exec(line);
  if(match)fields[match[1]]=Number(match[2]);
 }
 return ['tests','pass','fail','cancelled','skipped','todo'].every(k=>Number.isSafeInteger(fields[k]))?fields:null;
}
export function runSuite(root,s){
 const started=Date.now();
 const info={id:s.id,profile:s.profile,level:s.level,path:s.path};
 try{
  const target=safePath(root,s.path);
  const env=Object.fromEntries(allowedEnv.filter(k=>process.env[k]!==undefined).map(k=>[k,process.env[k]]));
  env.CI='true';
  const args=s.kind==='node-test'?['--test','--test-reporter=tap',target]:[target];
  const r=spawnSync(process.execPath,args,{cwd:root,env,encoding:'utf8',timeout:s.timeoutSeconds*1000,maxBuffer:2*1024*1024,killSignal:'SIGKILL',shell:false});
  const counts=s.kind==='node-test'?tapCounts(r.stdout||''):null;
  // Raw output can contain secrets or private fixtures. Do not upload it or echo it.
  const reason=r.error?(r.error.code==='ETIMEDOUT'?'timeout':r.error.code==='ENOBUFS'?'output-limit':'runner-error'):r.signal?'signal':r.status!==0?'nonzero-exit':s.kind==='node-test'&&(!counts||counts.tests===0||counts.pass===0||counts.fail>0||counts.cancelled>0)?'no-passing-assertions':null;
  return {...info,status:reason?'failed':'passed',reason,exitCode:r.status,counts,durationMs:Date.now()-started};
 }catch{return {...info,status:'failed',reason:'missing-or-unsafe-path',exitCode:null,counts:null,durationMs:Date.now()-started};}
}
export function main(args=process.argv.slice(2)){
 if(args.length>2)throw Error('Usage: node testing-engine/runner.mjs [unit|browser|all] [L1|L2|L3]');
 const [profile='all',level='L3']=args;
 const root=fileURLToPath(new URL('../',import.meta.url));
 const registry=validate(JSON.parse(readFileSync(new URL('./suites.json',import.meta.url),'utf8')));
 const suites=select(registry,profile,level);
 if(!suites.length)throw Error('No selected suites; not a pass');
 const rows=suites.map(s=>runSuite(root,s));
 const safe=(v,re)=>typeof v==='string'&&re.test(v)?v:null;
 const git=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',timeout:5000});
 const report={schemaVersion:1,engineVersion:version,repo:registry.repo,commit:safe(process.env.GITHUB_SHA||git.stdout?.trim(),/^[a-f0-9]{40,64}$/),runId:safe(process.env.GITHUB_RUN_ID,/^\d+$/),runAttempt:safe(process.env.GITHUB_RUN_ATTEMPT,/^\d+$/),profile,level,generatedAt:new Date().toISOString(),coverage:'registered-local-suites-only',passed:rows.filter(r=>r.status==='passed').length,failed:rows.filter(r=>r.status==='failed').length,suites:rows};
 const json=JSON.stringify(report,null,2)+'\n';
 writeFileSync(resolve(root,'testing-engine','report-'+profile+'.json'),json);
 console.log(json);
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Testing Engine '+profile+' / '+level+'\n\n'+rows.map(r=>'- '+r.id+': '+r.status+(r.reason?' ('+r.reason+')':'')).join('\n')+'\n\nRegistered suites only; real-device and production acceptance are separate.\n');
 return report.failed?1:0;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{process.exitCode=main();}catch{console.error('Testing Engine: invalid registry, profile, or report path; inspect local configuration.');process.exitCode=1;}
}
