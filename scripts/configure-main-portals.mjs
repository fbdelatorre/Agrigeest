// URL-only production transition. No table, policy, payment or signing key mutations.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {protectBackupFolder} from './production-backup-tools.mjs';
assert.ok(['--prepare-only','--publish-only'].includes(process.argv[2]));
const publish=process.argv[2]==='--publish-only',pointer='checks.local/licensing-local/main-rollout.local.json';
const project='qnhykflwwihdpahvktmb',origin='https://agrigeest.netlify.app';
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
let state=publish?JSON.parse(await readFile(pointer,'utf8')):{project,origin,folder:resolve('checks.local/production-backup-2026-11-26',randomBytes(6).toString('hex'))};
assert.equal(state.project,project);assert.equal(state.origin,origin);
if(!publish){await mkdir(state.folder);protectBackupFolder(state.folder);}
async function command(args,label){
 const r=spawnSync(cli,[...args,'--remote='+project,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:16*1024*1024});
 await writeFile(join(state.folder,label+'.private.json'),r.stdout??'');await writeFile(join(state.folder,label+'.private.log'),r.stderr??'');
 assert.equal(r.status,0,'MAIN_PORTAL_STEP_FAILED_'+label);return args.includes('list')?JSON.parse(r.stdout):null;
}
if(!publish){
 const token=(await readFile('checks.local/licensing-local/netlify-auth.local.txt','utf8')).trim();
 const response=await fetch('https://api.netlify.com/api/v1/sites/agrigeest.netlify.app',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(30000)});assert.ok(response.ok);
 const site=await response.json();await writeFile(join(state.folder,'netlify-before.private.json'),JSON.stringify(site));assert.equal(site.name,'agrigeest');assert.ok(site.published_deploy?.id);
 const secrets=await command(['secrets','list'],'secrets-before');
 const web=JSON.parse(await readFile('checks.local/licensing-local/latest-paid-period-web.local.json','utf8'));
 const before={AGRIGEST_LICENSE_INVITATION_PORTAL:'https://6b115d0b93ed291a616a8567--agrigeest.netlify.app/convite',AGRIGEST_LICENSE_ASAAS_CALLBACK_URL:web.url+'/pilot-plans',AGRIGEST_LICENSE_ASAAS_ADDITIONAL_CALLBACK_URLS:JSON.stringify([web.previousUrl+'/pilot-plans'])};
 for(const [name,value]of Object.entries(before)){assert.equal((secrets.find(s=>s.name===name)?.digest??secrets.find(s=>s.name===name)?.value),createHash('sha256').update(value).digest('hex'),'CURRENT_URL_DIFFERS_'+name);}
 const next={...before,AGRIGEST_LICENSE_INVITATION_PORTAL:origin+'/convite',AGRIGEST_LICENSE_ASAAS_CALLBACK_URL:origin+'/pilot-plans',AGRIGEST_LICENSE_ASAAS_ADDITIONAL_CALLBACK_URLS:JSON.stringify([web.previousUrl+'/pilot-plans',web.url+'/pilot-plans'])};
 await writeFile(join(state.folder,'portals-before.env'),Object.entries(before).map(([k,v])=>k+'='+v).join('\n')+'\n');
 await writeFile(join(state.folder,'portals-next.env'),Object.entries(next).map(([k,v])=>k+'='+v).join('\n')+'\n');
 // Verify the existing public app still uses the same database before the source transition.
 const html=await fetch(origin,{signal:AbortSignal.timeout(30000)}).then(r=>{assert.ok(r.ok);return r.text();});
 const main=html.match(/<script[^>]+src="([^"]+\.js)"/);assert.ok(main);
 const bundle=await fetch(new URL(main[1],origin),{signal:AbortSignal.timeout(30000)}).then(r=>r.text());assert.ok(bundle.includes(project+'.supabase.co'),'LIVE_PROJECT_MISMATCH');
 Object.assign(state,{prepared:true,previousDeploy:site.published_deploy.id,siteId:site.id,gitBranch:site.build_settings?.repo_branch,repository:site.build_settings?.repo_url,web:web.url,previousWeb:web.previousUrl});
 await writeFile(pointer,JSON.stringify(state,null,2));
 console.log(JSON.stringify({prepared:true,previousDeploy:state.previousDeploy,gitBranch:state.gitBranch,repository:state.repository,sameDatabaseVerified:true}));
}else{
 assert.ok(state.prepared&&!state.portalsPublished);
 await command(['secrets','set','--env-file',join(state.folder,'portals-next.env'),'--yes'],'configure-portals');
 const before=JSON.parse(await readFile(join(state.folder,'secrets-before.private.json'),'utf8')),after=await command(['secrets','list'],'secrets-after');
 const allowed=['AGRIGEST_LICENSE_INVITATION_PORTAL','AGRIGEST_LICENSE_ASAAS_CALLBACK_URL','AGRIGEST_LICENSE_ASAAS_ADDITIONAL_CALLBACK_URLS'];
 for(const s of before.filter(s=>!allowed.includes(s.name)))assert.equal(after.find(v=>v.name===s.name)?.digest??after.find(v=>v.name===s.name)?.value,s.digest??s.value,'UNRELATED_SECRET_CHANGED_'+s.name);
 for(const endpoint of ['team-invite','offline-authorization','asaas-checkout','asaas-check-payment'])for(const caller of [origin,state.web,state.previousWeb,'https://localhost','tauri://localhost']){
  const r=await fetch('https://'+project+'.supabase.co/functions/v1/'+endpoint,{method:'OPTIONS',headers:{Origin:caller,'Access-Control-Request-Headers':'authorization,apikey,content-type,x-application-name,x-supabase-api-version'},signal:AbortSignal.timeout(15000)});
  assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),caller,endpoint+' '+caller);await r.body?.cancel();
 }
 state.portalsPublished=true;state.previousOriginsPreserved=true;await writeFile(pointer,JSON.stringify(state,null,2));
 console.log('PASS: convites e pagamentos direcionados ao endereço principal; origens anteriores, chaves e demais configurações preservadas.');
}
