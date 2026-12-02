import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {backupFolder,quote} from './production-backup-tools.mjs';
import {invitationHomologationSql} from './invitation-homologation-sql.mjs';
const mode=process.argv[2];assert.ok(['--rehearse-only','--install-test-only','--verify-test-only'].includes(mode));
const pointer='checks.local/licensing-local/latest-hosted-invitation-test.local.json';
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder),backup=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.ok(backup.fullBackupComplete&&backup.nativeCopyValuesVerified);assert.match(backup.sourceProject,/^[a-z]{20}$/);
const baseline=JSON.parse(await readFile(join(root,'source-snapshot.private.json'),'utf8')),snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
const owner=JSON.parse(await readFile('checks.local/licensing-local/operational-bridge-2026-11-24/ownership-confirmation.local.json','utf8'));assert.ok(owner.confirmedByUser);
const context=JSON.parse(await readFile(join(root,'source-query-context.private.json'),'utf8')),settings=[['search_path',context.search_path],['TimeZone',context.timezone],['DateStyle',context.date_style],['extra_float_digits',context.extra_float_digits]].map(([k,v])=>'SELECT set_config('+quote(k)+','+quote(v)+',true);').join('');
const hash=value=>createHash('sha256').update(value).digest('hex');
let state,folder;
if(mode==='--rehearse-only'){
 folder=join(root,'hosted-invitation-'+randomBytes(6).toString('hex'));await mkdir(folder);
 state={folder,sourceBackup:root,project:backup.sourceProject,organization:randomUUID(),license:randomUUID(),preparedAt:new Date().toISOString(),rehearsed:false,installed:false};
}else{state=JSON.parse(await readFile(pointer,'utf8'));folder=state.folder;assert.equal(state.sourceBackup,root);assert.ok(state.rehearsed);if(mode==='--install-test-only')assert.ok(!state.installed);}
function run(exe,args,input,env=process.env){return spawnSync(exe,args,{input,env,windowsHide:true,encoding:'utf8',timeout:120000,maxBuffer:64*1024*1024});}
try{
 if(mode==='--rehearse-only'){
  const restore=backup.restore,docker=join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),secret=await readFile(join(restore.folder,'quarantine.env'),'utf8'),password=secret.split(/\r?\n/).find(l=>l.startsWith('POSTGRES_PASSWORD='))?.slice(18);assert.match(password??'',/^[a-f0-9]{64}$/);
  const env={...process.env,PGPASSWORD:password},db='agrigest_invite_test_'+randomBytes(6).toString('hex');
  const call=(args,input)=>run(docker,args,input,env);assert.equal(call(['start',restore.container]).status,0);
  try{
   const info=JSON.parse(call(['inspect','--format','{{json .}}',restore.container]).stdout);assert.equal(info.HostConfig.NetworkMode,'none');assert.equal(Object.keys(info.HostConfig.PortBindings??{}).length,0);
   let ready=false;for(let attempt=0;attempt<40;attempt++){if(call(['exec','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',restore.database,'-c','SELECT 1;']).status===0){ready=true;break;}await new Promise(resolve=>setTimeout(resolve,250));}assert.ok(ready,'Cópia isolada ainda não respondeu.');
   const dump=spawnSync(docker,['exec','-e','PGPASSWORD',restore.container,'pg_dump','-w','-U','supabase_admin','-d',restore.database,'--format=custom'],{env,windowsHide:true,maxBuffer:64*1024*1024});assert.equal(dump.status,0);await writeFile(join(folder,'before.dump'),dump.stdout);
   assert.equal(call(['exec','-e','PGPASSWORD',restore.container,'createdb','-w','-U','supabase_admin','-T','template0',db]).status,0);
   assert.equal(spawnSync(docker,['exec','-i','-e','PGPASSWORD',restore.container,'pg_restore','-w','-U','supabase_admin','-d',db,'--single-transaction','--exit-on-error'],{input:dump.stdout,env,windowsHide:true}).status,0);
   const sql=text=>call(['exec','-i','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1'],text);
   state.owner=sql(`SELECT id FROM auth.users WHERE lower(email)=lower(${quote(owner.ownerEmail)}) AND email_confirmed_at IS NOT NULL;`).stdout.trim();assert.match(state.owner,/^[a-f0-9-]{36}$/i);
   const artifacts=invitationHomologationSql({...state,definitions:baseline.security.functions});await writeFile(join(folder,'install-test.sql'),artifacts.install);await writeFile(join(folder,'close-test.sql'),artifacts.close);state.installSha256=hash(artifacts.install);
   const failed=sql(artifacts.install.replace(/COMMIT;\s*$/,"DO $$ BEGIN RAISE EXCEPTION 'EXPECTED_INVITE_SETUP_FAILURE';END $$;COMMIT;"));assert.notEqual(failed.status,0);assert.match(failed.stderr,/EXPECTED_INVITE_SETUP_FAILURE/);
   assert.equal(sql("SELECT to_regclass('licensing_private.invitation_homologations') IS NULL;").stdout.trim(),'t');
   const applied=sql(artifacts.install);await writeFile(join(folder,'install-errors.private.log'),applied.stderr);assert.equal(applied.status,0,'Ensaio de preparação falhou.');
   let test=await readFile('tests/hosted-invitation-homologation.sql','utf8');test=test.replaceAll('__ORG__',state.organization).replaceAll('__OWNER__',state.owner);
   const tested=sql(test);await writeFile(join(folder,'sql-test.private.log'),tested.stdout+tested.stderr);assert.equal(tested.status,0,'Teste dos limites de homologação falhou.');
   const beforeClose=sql(settings+'SELECT v->\'data\' FROM ('+snapshot+')q(v);');assert.equal(beforeClose.status,0);const rows=JSON.parse(beforeClose.stdout.trim().split(/\r?\n/).at(-1));
   assert.ok(baseline.data.filter(t=>t.name.startsWith('public.')||t.name.startsWith('auth.')).every(t=>rows.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)));
   assert.equal(sql(artifacts.close).status,0);assert.equal(sql(`SELECT licensing_private.invitation_homologation_allowed(${quote(state.organization)});`).stdout.trim(),'f');
   state.rehearsed=true;state.originalPublicAndAuthDataPreserved=true;state.expiryAndWrongRecipientVerified=true;state.closeVerified=true;
   console.log('PASS: convite temporário ensaiado em cópia sem rede, com conta incorreta e licença real bloqueadas, expiração e encerramento conferidos. Dados públicos e Auth preservados.');
  }finally{call(['stop',restore.container]);}
 }else{
  assert.ok(Date.now()-Date.parse(backup.at)<24*3600000,'Atualizar backup antes da instalação.');
  const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
  async function remote(text,name,readOnly=true){const file=join(folder,name+'.sql');await writeFile(file,text);const r=run(cli,['db','query','--remote='+state.project,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output','json','--log-level','error']);await writeFile(join(folder,name+'.output.private.json'),r.stdout??'');await writeFile(join(folder,name+'.errors.private.log'),r.stderr??'');assert.equal(r.status,0,'Etapa remota incompleta: '+name);return JSON.parse(r.stdout).rows;}
  if(mode==='--install-test-only'){
   const live=(await remote('SELECT v FROM ('+snapshot+')q(v);','preflight'))[0].v;assert.equal(live.securitySha256,baseline.securitySha256,'Esquema mudou: refazer ensaio.');
   assert.ok(baseline.data.filter(t=>t.name.startsWith('public.')).every(t=>live.data.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)),'Lançamentos mudaram: atualizar backup.');
   const install=await readFile(join(folder,'install-test.sql'),'utf8');assert.equal(hash(install),state.installSha256);await remote(install,'install-test',false);
  }
  const [verified]=await remote(`SELECT EXISTS(SELECT 1 FROM licensing_private.invitation_homologations h JOIN licensing_private.organizations o ON o.id=h.organization_id JOIN licensing.licenses l ON l.id=o.license_id WHERE h.organization_id=${quote(state.organization)} AND h.revoked_at IS NULL AND h.expires_at>now() AND o.operational_institution_id IS NULL AND l.id=${quote(state.license)} AND l.owner_id=${quote(state.owner)} AND l.status='pending' AND l.complimentary AND l.amount_minor=0 AND NOT l.test_mode) AS test_only,NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS disabled,NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) AS unenforced,NOT EXISTS(SELECT 1 FROM licensing.licenses WHERE status<>'pending') AS all_pending;`,'verify-test');
  assert.ok(verified.test_only&&verified.disabled&&verified.unenforced&&verified.all_pending);state.installed=true;delete state.failure;
  console.log('PASS: homologação temporária preparada somente para organização fictícia sem vínculo agrícola. Todas as licenças seguem pendentes; controles comerciais e fazendas reais não foram ativados.');
 }
}catch(e){state.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(folder,'state.json'),JSON.stringify(state,null,2));}
