import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {backupFolder,quote} from './production-backup-tools.mjs';
const mode=process.argv[2];assert.ok(['--rehearse-only','--authorize-designated-account'].includes(mode));
const pointer='checks.local/licensing-local/latest-hosted-platform-manager.local.json',index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder),backup=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.ok(backup.fullBackupComplete&&backup.nativeCopyValuesVerified);assert.match(backup.sourceProject,/^[a-z]{20}$/);
const confirmation=JSON.parse(await readFile('checks.local/licensing-local/platform-admin-confirmation.local.json','utf8'));assert.ok(confirmation.confirmedByUser);assert.match(confirmation.email,/^[^\s'@]+@[^\s'@]+\.[^\s'@]+$/);
const snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,''),baseline=JSON.parse(await readFile(join(root,'source-snapshot.private.json'),'utf8'));
const context=JSON.parse(await readFile(join(root,'source-query-context.private.json'),'utf8')),settings=[['search_path',context.search_path],['TimeZone',context.timezone],['DateStyle',context.date_style],['extra_float_digits',context.extra_float_digits]].map(([k,v])=>'SELECT set_config('+quote(k)+','+quote(v)+',true);').join('');
const sha=value=>createHash('sha256').update(value).digest('hex');
let state,folder;
if(mode==='--rehearse-only'){folder=join(root,'platform-manager-'+randomBytes(6).toString('hex'));await mkdir(folder);state={folder,sourceBackup:root,project:backup.sourceProject,rehearsed:false,authorized:false};}
else{state=JSON.parse(await readFile(pointer,'utf8'));folder=state.folder;assert.ok(state.rehearsed&&!state.authorized);assert.equal(state.sourceBackup,root);}
const sql=`BEGIN;SELECT pg_advisory_xact_lock(hashtextextended('agrigest-platform-manager-setup-v1',0));
DO $manager$ DECLARE target uuid;BEGIN
 SELECT id INTO STRICT target FROM auth.users WHERE lower(email)=lower(${quote(confirmation.email)}) AND email_confirmed_at IS NOT NULL AND deleted_at IS NULL AND (banned_until IS NULL OR banned_until<=now());
 IF EXISTS(SELECT 1 FROM licensing_private.platform_admins WHERE user_id<>target) THEN RAISE EXCEPTION 'OTHER_PLATFORM_MANAGER_REQUIRES_REVIEW';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) OR EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) THEN RAISE EXCEPTION 'KEEP_COMMERCIAL_CONTROLS_DISABLED';END IF;
 INSERT INTO licensing_private.platform_admins(user_id,require_mfa) VALUES(target,true) ON CONFLICT(user_id) DO UPDATE SET require_mfa=true;
 IF NOT EXISTS(SELECT 1 FROM licensing.events WHERE actor_id=target AND action='platform_manager_setup' AND details->>'method'='explicitly_confirmed_account_mfa_required') THEN
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(NULL,target,'platform_manager_setup',jsonb_build_object('method','explicitly_confirmed_account_mfa_required','performed_via','authorized_database_setup','mfa_required',true));END IF;
END $manager$;COMMIT;`;
function run(exe,args,input,env=process.env){return spawnSync(exe,args,{input,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:64*1024*1024});}
try{
 if(mode==='--rehearse-only'){
  await writeFile(join(folder,'authorize-designated-account.private.sql'),sql);state.sqlSha256=sha(sql);
  const restore=backup.restore,secret=await readFile(join(restore.folder,'quarantine.env'),'utf8'),password=secret.split(/\r?\n/).find(line=>line.startsWith('POSTGRES_PASSWORD='))?.slice(18);assert.match(password??'',/^[a-f0-9]{64}$/);
  const docker=join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),env={...process.env,PGPASSWORD:password},db='agrigest_manager_test_'+randomBytes(6).toString('hex'),call=(args,input)=>run(docker,args,input,env);
  assert.equal(call(['start',restore.container]).status,0);
  try{
   const info=JSON.parse(call(['inspect','--format','{{json .}}',restore.container]).stdout);assert.equal(info.HostConfig.NetworkMode,'none');assert.equal(Object.keys(info.HostConfig.PortBindings??{}).length,0);
   let ready=false;for(let attempt=0;attempt<40;attempt++){if(call(['exec','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',restore.database,'-c','SELECT 1;']).status===0){ready=true;break;}await new Promise(resolve=>setTimeout(resolve,250));}assert.ok(ready);
   const dump=spawnSync(docker,['exec','-e','PGPASSWORD',restore.container,'pg_dump','-w','-U','supabase_admin','-d',restore.database,'--format=custom'],{env,windowsHide:true,maxBuffer:64*1024*1024});assert.equal(dump.status,0);assert.equal(call(['exec','-e','PGPASSWORD',restore.container,'createdb','-w','-U','supabase_admin','-T','template0',db]).status,0);
   assert.equal(spawnSync(docker,['exec','-i','-e','PGPASSWORD',restore.container,'pg_restore','-w','-U','supabase_admin','-d',db,'--single-transaction','--exit-on-error'],{input:dump.stdout,env,windowsHide:true}).status,0);
   const execute=text=>call(['exec','-i','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1'],text);
   state.account=execute(`SELECT id FROM auth.users WHERE lower(email)=lower(${quote(confirmation.email)}) AND email_confirmed_at IS NOT NULL;`).stdout.trim();assert.match(state.account,/^[a-f0-9-]{36}$/i);
   const failed=execute(sql.replace(/COMMIT;\s*$/,"DO $$ BEGIN RAISE EXCEPTION 'EXPECTED_MANAGER_SETUP_FAILURE';END $$;COMMIT;"));assert.notEqual(failed.status,0);assert.match(failed.stderr,/EXPECTED_MANAGER_SETUP_FAILURE/);
   assert.equal(execute('SELECT count(*) FROM licensing_private.platform_admins;').stdout.trim(),'0');assert.equal(execute(sql).status,0);
   const tested=execute((await readFile('tests/hosted-platform-manager.sql','utf8')).replaceAll('__MANAGER__',state.account));await writeFile(join(folder,'mfa-test.private.log'),tested.stdout+tested.stderr);assert.equal(tested.status,0,'Ensaio de MFA do gestor falhou.');
   const rows=JSON.parse(execute(settings+'SELECT v->\'data\' FROM ('+snapshot+')q(v);').stdout.trim().split(/\r?\n/).at(-1));assert.ok(baseline.data.filter(t=>t.name.startsWith('public.')||t.name.startsWith('auth.')).every(t=>rows.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)));
   state.rehearsed=true;state.mfaAndOtherAccountGuardsVerified=true;state.originalPublicAndAuthDataPreserved=true;console.log('PASS: autorização exclusiva ensaiada em cópia isolada; MFA, fator revogado, sessão vencida e outra conta conferidos. Dados públicos e Auth preservados.');
  }finally{call(['stop',restore.container]);}
 }else{
  assert.ok(Date.now()-Date.parse(backup.at)<24*3600000);assert.equal(sha(sql),state.sqlSha256);
  const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
  async function remote(text,name,readOnly=true){const file=join(folder,name+'.sql');await writeFile(file,text);const result=run(cli,['db','query','--remote='+state.project,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output','json','--log-level','error']);await writeFile(join(folder,name+'.output.private.json'),result.stdout??'');await writeFile(join(folder,name+'.errors.private.log'),result.stderr??'');assert.equal(result.status,0,'Etapa administrativa incompleta: '+name);return JSON.parse(result.stdout).rows;}
  const live=(await remote('SELECT v FROM ('+snapshot+')q(v);','manager-preflight'))[0].v;assert.equal(live.securitySha256,baseline.securitySha256,'Estrutura mudou: revisar ensaio.');
  await remote(sql,'authorize-manager',false);
  const [result]=await remote(`SELECT (SELECT count(*) FROM licensing_private.platform_admins)=1 AS exclusive,EXISTS(SELECT 1 FROM licensing_private.platform_admins a JOIN auth.users u ON u.id=a.user_id WHERE a.user_id=${quote(state.account)} AND lower(u.email)=lower(${quote(confirmation.email)}) AND u.email_confirmed_at IS NOT NULL AND a.require_mfa) AS designated_mfa_required,NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS controls_disabled;`,'manager-verify');assert.ok(result.exclusive&&result.designated_mfa_required&&result.controls_disabled);state.authorized=true;state.awaitingManualMfa=true;
  console.log('PASS: somente a conta administrativa previamente confirmada foi autorizada, exigindo MFA. Nenhuma licença, cobrança, vínculo de fazenda ou fator de autenticação foi criado/ativado.');
 }
}catch(e){state.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(folder,'state.json'),JSON.stringify(state,null,2));}
