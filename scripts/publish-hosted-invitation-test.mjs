import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const mode=process.argv[2];assert.ok(['--publish-held','--enable-test','--refresh-function','--verify'].includes(mode));
const pointer='checks.local/licensing-local/latest-hosted-invitation-test.local.json',state=JSON.parse(await readFile(pointer,'utf8')),web=JSON.parse(await readFile('checks.local/licensing-local/latest-auth-web.local.json','utf8'));
assert.ok(state.installed&&state.rehearsed&&web.published&&web.authRedirectsConfigured&&web.productionUnchanged);assert.equal(web.project,state.project);assert.equal(web.invitationTestOrganizationId,state.organization);
const url=new URL(web.url);assert.equal(url.protocol,'https:');assert.match(url.hostname,/^[a-f0-9]{24}--agrigeest\.netlify\.app$/);
const folder=join(state.folder,'function-package'),cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe'),sha=value=>createHash('sha256').update(value).digest('hex');
const fingerprint=secret=>{const value=secret?.digest??secret?.value;assert.match(value??'',/^[a-f0-9]{64}$/);return value;};
async function command(args,label){const r=spawnSync(cli,[...args,'--remote='+state.project,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:16*1024*1024});await writeFile(join(state.folder,label+'.output.private.json'),r.stdout??'');await writeFile(join(state.folder,label+'.errors.private.log'),r.stderr??'');assert.equal(r.status,0,'Publicação incompleta: '+label);return r.stdout;}
try{
 if(mode==='--refresh-function'){
  assert.ok(state.functionPublished);
  const source='licensing-server-local/supabase/functions';
  await writeFile(join(folder,'supabase','functions','team-invite','index.ts'),await readFile(join(source,'team-invite','index.ts')));
  for(const name of (await readdir(join(source,'_shared'))).filter(name=>/^[A-Za-z]+\.mjs$/.test(name)))await writeFile(join(folder,'supabase','functions','_shared',name),await readFile(join(source,'_shared',name)));
  await command(['functions','deploy','team-invite','--workdir',folder,'--use-api','--no-verify-jwt','--yes'],'invitation-function-refresh');
 }
 if(mode==='--publish-held'){
  assert.ok(!state.functionPublished);
  await mkdir(join(folder,'supabase','functions','team-invite'),{recursive:true});await mkdir(join(folder,'supabase','functions','_shared'),{recursive:true});
  const source='licensing-server-local/supabase/functions';
  await writeFile(join(folder,'supabase','functions','team-invite','index.ts'),await readFile(join(source,'team-invite','index.ts')));
  for(const name of (await readdir(join(source,'_shared'))).filter(name=>/^[A-Za-z]+\.mjs$/.test(name)))await writeFile(join(folder,'supabase','functions','_shared',name),await readFile(join(source,'_shared',name)));
  await writeFile(join(folder,'supabase','config.toml'),'project_id = "hosted-invitation-test"\n[functions.team-invite]\nverify_jwt = false\n');
  const before=JSON.parse(await command(['functions','list'],'invitation-functions-before'));assert.ok(before.some(f=>(f.slug??f.name)==='team-invite'));state.functionsBefore=before;
  const secrets=JSON.parse(await command(['secrets','list'],'invitation-secrets-before'));
  for(const name of ['AGRIGEST_HOSTED_LICENSING_ENABLED','AGRIGEST_OFFLINE_ENABLED'])assert.equal(fingerprint(secrets.find(s=>s.name===name)),sha('false'),'Controle geral deve permanecer desligado.');
  const file=join(state.folder,'invitation-held.env');await writeFile(file,'AGRIGEST_HOSTED_TEAM_INVITES_ENABLED=false\nAGRIGEST_LICENSE_INVITATION_PORTAL='+web.url+'/convite\n');
  await command(['secrets','set','--env-file',file,'--yes'],'invitation-held-secrets');
  await command(['functions','deploy','team-invite','--workdir',folder,'--use-api','--no-verify-jwt','--yes'],'invitation-function-deploy');state.functionPublished=true;
 }
 if(mode==='--enable-test'){
  assert.ok(state.functionPublished&&!state.invitationTestEnabled);
  // This artifact is written only after the separately approved API config push.
  const api=JSON.parse(await readFile(join(state.folder,'api-schema-result.json'),'utf8'));assert.ok(api.passed&&api.privateSchemaNotExposed);
  const file=join(state.folder,'invitation-enabled.env');await writeFile(file,'AGRIGEST_HOSTED_TEAM_INVITES_ENABLED=true\nAGRIGEST_TEAM_MAIL_ENABLED=true\n');
  await command(['secrets','set','--env-file',file,'--yes'],'invitation-test-enable');state.invitationTestEnabled=true;
 }
 assert.ok(state.functionPublished);
 const after=JSON.parse(await command(['functions','list'],'invitation-functions-after'));
 const stable=value=>Object.fromEntries(Object.entries(value).filter(([name])=>!['version','updated_at'].includes(name)));
 for(const original of state.functionsBefore.filter(f=>(f.slug??f.name)!=='team-invite'))assert.deepEqual(stable(after.find(f=>f.id===original.id)),stable(original),'Outra função foi alterada.');
 const secrets=JSON.parse(await command(['secrets','list'],'invitation-secrets-after'));
 for(const name of ['AGRIGEST_HOSTED_LICENSING_ENABLED','AGRIGEST_OFFLINE_ENABLED'])assert.equal(fingerprint(secrets.find(s=>s.name===name)),sha('false'));
 const previous=JSON.parse(await readFile(join(state.folder,'invitation-secrets-before.output.private.json'),'utf8'));
 const allowed=['AGRIGEST_HOSTED_TEAM_INVITES_ENABLED','AGRIGEST_TEAM_MAIL_ENABLED','AGRIGEST_LICENSE_INVITATION_PORTAL'];
 for(const original of previous.filter(s=>!allowed.includes(s.name)))assert.equal(fingerprint(secrets.find(s=>s.name===original.name)),fingerprint(original),'Outro segredo mudou.');
 const checks=[];
 for(const name of ['asaas-webhook','asaas-checkout','asaas-check-payment','asaas-reconcile','offline-authorization','team-invite']){
  const expected=name==='team-invite'&&state.invitationTestEnabled?401:503;
  const response=await fetch(`https://${state.project}.supabase.co/functions/v1/${name}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer invalid-homologation-token',...(name==='team-invite'&&state.invitationTestEnabled?{Origin:web.url}:{})},body:'{}',redirect:'error',signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,expected,name);await response.body?.cancel();checks.push({name,status:expected,passed:true});
 }
 if(state.invitationTestEnabled){
  const requested=['authorization','apikey','content-type','x-client-info','x-application-name','x-agrigest-institution-id','x-supabase-api-version'];
  const preflight=await fetch(`https://${state.project}.supabase.co/functions/v1/team-invite`,{method:'OPTIONS',headers:{Origin:web.url,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':requested.join(',')},redirect:'error',signal:AbortSignal.timeout(15000)});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),web.url);
  const allowed=(preflight.headers.get('Access-Control-Allow-Headers')??'').toLowerCase().split(',').map(value=>value.trim());for(const header of requested)assert.ok(allowed.includes(header),'Cabeçalho do aplicativo não permitido: '+header);await preflight.body?.cancel();
  checks.push({name:'team-invite-preflight',status:204,passed:true,applicationHeadersAccepted:true});
  const response=await fetch(`https://${state.project}.supabase.co/functions/v1/team-invite`,{method:'POST',headers:{Origin:'https://foreign.example.test','Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(response.status,403);await response.body?.cancel();
 }
 delete state.failure;state.functionVerified=true;await writeFile(join(state.folder,'function-test-result.json'),JSON.stringify({passed:true,invitationTestEnabled:!!state.invitationTestEnabled,generalGateDisabled:true,otherFunctionsAndSecretsPreserved:true,checks},null,2));
 console.log(state.invitationTestEnabled?'PASS: somente o teste de convites foi habilitado; JWT inválido e origem indevida recusados. Cobrança e offline continuam bloqueados.':'PASS: nova versão do convite publicada ainda bloqueada. Demais funções e segredos preservados; API continua aguardando autorização específica.');
}catch(e){state.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(state.folder,'state.json'),JSON.stringify(state,null,2));}
