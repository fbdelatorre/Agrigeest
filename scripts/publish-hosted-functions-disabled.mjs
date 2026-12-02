// Publishes only the six new licensing endpoints, never prunes existing functions.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {webcrypto,randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {backupFolder} from './production-backup-tools.mjs';
import {createOfflineSigner} from '../licensing-server-local/supabase/functions/_shared/offlineAuthorization.mjs';
const mode=process.argv[2];assert.ok(['--prepare','--publish-disabled','--verify-disabled'].includes(mode));
const names=['asaas-webhook','asaas-checkout','asaas-check-payment','asaas-reconcile','team-invite','offline-authorization'];
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder),backup=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
const installed=JSON.parse(await readFile('checks.local/licensing-local/latest-inactive-installation.local.json','utf8'));assert.ok(installed.completed&&installed.disabled&&installed.unenforced);
assert.match(backup.sourceProject,/^[a-z]{20}$/);const project=backup.sourceProject;
const pointer='checks.local/licensing-local/latest-hosted-functions.local.json';
const sha=value=>createHash('sha256').update(value).digest('hex');
let state,folder;
if(mode==='--prepare'){
 folder=join(root,'hosted-functions-'+randomBytes(6).toString('hex'));await mkdir(join(folder,'supabase','functions'),{recursive:true});
 const source='licensing-server-local/supabase/functions',files=[];
 for(const name of [...names,'_shared']){
  const target=join(folder,'supabase','functions',name);await mkdir(target);
  for(const file of name==='_shared'?(await readdir(join(source,name))).filter(f=>/^[A-Za-z]+\.mjs$/.test(f)):['index.ts']){
   const body=await readFile(join(source,name,file));await writeFile(join(target,file),body);files.push({name:name+'/'+file,sha256:sha(body)});
  }
 }
 await writeFile(join(folder,'supabase','config.toml'),'project_id = "agrigest-hosted-licensing"\n'+names.map(n=>'\n[functions.'+n+']\nverify_jwt = false\n').join(''));
 const values={};for(const line of (await readFile('checks.local/licensing-local/resend-validation.env.local','utf8')).split(/\r?\n/)){const at=line.indexOf('=');if(at>0&&!line.trimStart().startsWith('#'))values[line.slice(0,at).trim()]=line.slice(at+1).trim();}
 assert.match(values.RESEND_API_KEY??'',/^re_[A-Za-z0-9_-]+$/);
 const key=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']),jwk=await webcrypto.subtle.exportKey('jwk',key.privateKey),signer=await createOfflineSigner(jwk);
 await writeFile(join(folder,'offline-public.json'),JSON.stringify(signer.publicConfig),{flag:'wx'});
 const secrets={AGRIGEST_PROJECT_REF:project,AGRIGEST_HOSTED_LICENSING_ENABLED:'false',AGRIGEST_TEAM_MAIL_ENABLED:'false',AGRIGEST_OFFLINE_ENABLED:'false',
  AGRIGEST_OFFLINE_AUDIENCE:'agrigest-offline-v1:'+project,AGRIGEST_OFFLINE_SIGNING_PRIVATE_JWK:JSON.stringify(jwk),AGRIGEST_OFFLINE_SIGNING_KID:signer.publicConfig.kid,
  AGRIGEST_LICENSE_TEAM_INVITE_SECRET:randomBytes(32).toString('hex'),AGRIGEST_LICENSE_RESEND_API_KEY:values.RESEND_API_KEY,AGRIGEST_LICENSE_TEAM_MAIL_FROM:'acesso@xn--dzsoluoesagricolas-dvb.com.br',
  AGRIGEST_LICENSE_ASAAS_ENV:'production',AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION:'false',AGRIGEST_LICENSE_ASAAS_WEBHOOK_TOKEN:randomBytes(32).toString('hex'),AGRIGEST_LICENSE_ASAAS_RECONCILE_TOKEN:randomBytes(32).toString('hex')};
 await writeFile(join(folder,'server-secrets.env'),Object.entries(secrets).map(([k,v])=>k+'='+v).join('\n'),{flag:'wx'});
 state={folder,project,preparedAt:new Date().toISOString(),files,secretNames:Object.keys(secrets),secretsConfigured:false,published:false,verified:false};
 await writeFile(pointer,JSON.stringify(state));await writeFile(join(folder,'state.json'),JSON.stringify(state));
 console.log('PASS: pacote privado preparado com seis funções, chave offline e segredos próprios; todos os controles desligados. Nenhum segredo exibido ou publicado.');process.exit(0);
}
state=JSON.parse(await readFile(pointer,'utf8'));folder=state.folder;
assert.equal(state.project,project);const packageRoot=backupFolder(dirname(resolve(folder)));assert.ok(resolve(folder).startsWith(packageRoot+'\\hosted-functions-'));
for(const file of state.files)assert.equal(sha(await readFile(join(folder,'supabase','functions',file.name))),file.sha256);
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
async function command(args,name){
 const r=spawnSync(cli,[...args,'--remote='+project,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:16*1024*1024});
 await writeFile(join(folder,name+'.output.private.json'),r.stdout??'');await writeFile(join(folder,name+'.errors.private.log'),r.stderr??'');
 if(r.status!==0)throw Error('Etapa não concluída: '+name+'. Consulte o relatório privado antes de repetir.');return r.stdout;
}
try{
 if(mode==='--publish-disabled'){
  assert.equal(state.published,false,'Já publicado: usar somente --verify-disabled.');
  const existing=JSON.parse(await command(['functions','list'],'functions-before'));
  assert.ok(existing.every(f=>!names.includes(f.slug??f.name)),'Função com nome existente: revisar antes de substituir.');state.previousFunctions=existing;
  const oldSecrets=JSON.parse(await command(['secrets','list'],'secrets-before'));
  if(!state.secretsConfigured){assert.ok(oldSecrets.every(s=>!state.secretNames.includes(s.name)),'Segredo com nome existente: revisar antes de substituir.');await command(['secrets','set','--env-file',join(folder,'server-secrets.env'),'--yes'],'configure-disabled-secrets');state.secretsConfigured=true;await writeFile(pointer,JSON.stringify(state));}
  await command(['functions','deploy',...names,'--workdir',folder,'--use-api','--no-verify-jwt','--jobs','2','--yes'],'deploy-six-functions');
  state.published=true;await writeFile(pointer,JSON.stringify(state));
 }
 assert.ok(state.published);
 const originalSecrets=JSON.parse(await readFile(join(folder,'secrets-before.output.private.json'),'utf8'));
 const currentSecrets=JSON.parse(await command(['secrets','list'],'secrets-after'));
 for(const original of originalSecrets){const current=currentSecrets.find(s=>s.name===original.name);assert.ok(current,'Um segredo anterior desapareceu.');const expected=original.digest??original.value,observed=current.digest??current.value;assert.match(expected??'',/^[a-f0-9]{64}$/);assert.match(observed??'',/^[a-f0-9]{64}$/);assert.equal(observed,expected,'Um segredo anterior mudou.');}
 for(const name of state.secretNames)assert.ok(currentSecrets.some(s=>s.name===name),'Segredo novo ausente.');
 state.existingSecretsPreserved=true;
 const after=JSON.parse(await command(['functions','list'],'functions-after'));
 state.existingFunctionRevisionChanges=[];
 for(const original of state.previousFunctions){
  const current=after.find(f=>f.id===original.id);assert.ok(current,'Uma função anterior desapareceu.');
  // Updating project-wide environment secrets can advance revisions without
  // changing the deployed bundle. Compare every other field, including hash/JWT.
  const stable=value=>Object.fromEntries(Object.entries(value).filter(([key])=>!['version','updated_at'].includes(key)));
  assert.deepEqual(stable(current),stable(original),'Código ou configuração de uma função anterior mudou.');
  if(current.version!==original.version)state.existingFunctionRevisionChanges.push({name:original.slug??original.name,before:original.version,after:current.version,codeHashUnchanged:true});
 }
 for(const name of names)assert.ok(after.some(f=>(f.slug??f.name)===name));
 const checks=[];
 for(const name of names){
  const url=`https://${project}.supabase.co/functions/v1/${name}`;
  for(const [method,origin,expected] of [['POST',null,503],['POST','https://foreign.example.test',403],['GET',null,405],['OPTIONS','https://agrigeest.netlify.app',204]]){
   const response=await fetch(url,{method,headers:{...(origin?{Origin:origin}:{}),...(method==='POST'?{'Content-Type':'application/json',Authorization:'Bearer invalid-homologation-token'}:{})},...(method==='POST'?{body:'{}'}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
   assert.equal(response.status,expected,name+' '+method);
   if(expected===503)assert.deepEqual(await response.json(),{error:'LICENSING_NOT_ENABLED'});else await response.body?.cancel();
   if(origin==='https://agrigeest.netlify.app')assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);
   checks.push({name,method,expected,passed:true});
  }
 }
 state.verified=true;delete state.failure;state.verifiedAt=new Date().toISOString();await writeFile(join(folder,'verification.json'),JSON.stringify({passed:true,controlsDisabled:true,existingFunctionsPreserved:true,existingSecretsPreserved:true,revisionChanges:state.existingFunctionRevisionChanges,checks},null,2));
 console.log('PASS: seis funções publicadas e 24 verificações HTTP aprovadas; endpoints desativados, origens indevidas recusadas e funções anteriores preservadas. Nenhuma cobrança, convite ou autorização emitida.');
}catch(e){state.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(pointer,JSON.stringify(state));await writeFile(join(folder,'state.json'),JSON.stringify(state));}
