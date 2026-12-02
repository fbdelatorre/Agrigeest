// Two explicit modes: isolated rehearsal or the user-authorized inactive installation.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {backupFolder,quote,qualified} from './production-backup-tools.mjs';
const mode=process.argv[2];assert.ok(['--rehearse-only','--install-inactive'].includes(mode),'Modo explícito obrigatório.');
const pointer=JSON.parse(await readFile('checks.local/licensing-local/latest-publication-package.local.json','utf8'));
assert.ok(pointer.completed&&!pointer.productionReady);
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder);
assert.ok(resolve(pointer.folder).startsWith(resolve(root)+ '\\publication-'));
const manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8')),
 pack=JSON.parse(await readFile(join(pointer.folder,'manifest.json'),'utf8'));
assert.ok(manifest.fullBackupComplete&&manifest.nativeCopyValuesVerified&&pack.completed&&pack.failedMigrationRolledBack&&pack.activationBlockedVerified&&pack.originalRecordsPreserved);
assert.match(manifest.sourceProject,/^[a-z]{20}$/);
const hash=v=>createHash('sha256').update(v).digest('hex');
const install=await readFile(join(pointer.folder,'01-instalar.sql'),'utf8');assert.equal(hash(install),pack.installSha256);
assert.match(install,/^--[^\n]*\nBEGIN;/);assert.match(install,/COMMIT;\s*$/);
for(const part of pack.inputFiles){
 // The immutable package holds all source hashes; publication must use the reviewed artifact.
 assert.match(part.sha256,/^[a-f0-9]{64}$/);
}
const snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
const baseline=JSON.parse(await readFile(join(root,'source-snapshot.private.json'),'utf8'));
const context=JSON.parse(await readFile(join(root,'source-query-context.private.json'),'utf8'));
const settings=[['search_path',context.search_path],['TimeZone',context.timezone],['DateStyle',context.date_style],['extra_float_digits',context.extra_float_digits]].map(([k,v])=>'SELECT set_config('+quote(k)+','+quote(v)+',true);').join('');
const publicTables=baseline.data.filter(t=>t.name.startsWith('public.'));
assert.ok(publicTables.length>20);
const locks='LOCK TABLE '+publicTables.map(t=>qualified(t.name)).join(',')+' IN ACCESS EXCLUSIVE MODE NOWAIT;';
const before=`CREATE TEMP TABLE inactive_release_original_rows ON COMMIT DROP AS SELECT v->'data' AS data FROM (${snapshot})q(v);`;
const after=`DO $preserve$ DECLARE current_rows jsonb; original record;BEGIN
 SELECT v->'data' INTO current_rows FROM (${snapshot})q(v);
 FOR original IN SELECT x->>'name' AS name,x->>'sha256' AS sha256,x->>'rows' AS rows FROM inactive_release_original_rows,jsonb_array_elements(data)x WHERE x->>'name' LIKE 'public.%' LOOP
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(current_rows)x WHERE x->>'name'=original.name AND x->>'sha256'=original.sha256 AND x->>'rows'=original.rows) THEN RAISE EXCEPTION 'EXISTING_RECORDS_CHANGED_ABORT';END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE environment IS NOT NULL OR project_ref IS NOT NULL OR operational_enabled OR billing_enabled OR offline_enabled OR production_approved) OR EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) THEN RAISE EXCEPTION 'INACTIVE_INSTALLATION_REQUIRED';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.publication_approvals WHERE hosted_backend_verified OR clients_verified OR mail_verified OR rollback_verified) THEN RAISE EXCEPTION 'UNVERIFIED_APPROVAL_FORBIDDEN';END IF;
END $preserve$;`;
const wrapped=install.replace('BEGIN;','BEGIN;SET LOCAL lock_timeout=\'5s\';SET LOCAL statement_timeout=\'45s\';'+settings+locks+before).replace(/COMMIT;\s*$/,settings+after+'COMMIT;');
const folder=join(root,'inactive-'+randomBytes(6).toString('hex'));await mkdir(folder);await writeFile(join(folder,'install-private.sql'),wrapped,{flag:'wx'});
const proofFile=join(pointer.folder,'inactive-wrapper-proof.json');
let report={at:new Date().toISOString(),mode,completed:false,installationSha256:hash(wrapped),productionWriteAttempted:false};
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
function run(exe,args,input,env={...process.env}){return spawnSync(exe,args,{input,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:64*1024*1024});}
async function remote(text,name,readOnly=true){
 const file=join(folder,name+'.sql');await writeFile(file,text);
 const result=run(cli,['db','query','--remote='+manifest.sourceProject,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output','json','--log-level','error']);
 await writeFile(join(folder,name+'.output.private.json'),result.stdout??'');await writeFile(join(folder,name+'.errors.private.log'),result.stderr??'');
 if(result.status!==0)throw Error('Falha na etapa '+name+'; verificar o diagnóstico privado antes de repetir.');return JSON.parse(result.stdout).rows;
}
try{
 if(mode==='--rehearse-only'){
  const restore=manifest.restore;assert.match(restore.container,/^agrigest_restore_prod_[a-f0-9]{12}$/);
  const secret=await readFile(join(restore.folder,'quarantine.env'),'utf8'),password=secret.split(/\r?\n/).find(l=>l.startsWith('POSTGRES_PASSWORD='))?.slice(18);assert.match(password??'',/^[a-f0-9]{64}$/);
  const docker=join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),env={...process.env,PGPASSWORD:password},db='agrigest_inactive_test_'+randomBytes(6).toString('hex');
  const call=(args,input)=>run(docker,args,input,env);
  assert.equal(call(['start',restore.container]).status,0);
  try{
   const info=JSON.parse(call(['inspect','--format','{{json .}}',restore.container]).stdout);assert.equal(info.HostConfig.NetworkMode,'none');assert.equal(Object.keys(info.HostConfig.PortBindings??{}).length,0);
   assert.equal(call(['exec','-e','PGPASSWORD',restore.container,'createdb','-w','-U','supabase_admin','-T','template0',db]).status,0);
   const dump=await readFile(join(pointer.folder,'before-publication.dump'));
   const restored=spawnSync(docker,['exec','-i','-e','PGPASSWORD',restore.container,'pg_restore','-w','-U','supabase_admin','-d',db,'--single-transaction','--exit-on-error'],{input:dump,env,windowsHide:true});assert.equal(restored.status,0);
   const sql=text=>call(['exec','-i','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1'],text);
   const failed=sql(wrapped.replace(/COMMIT;\s*$/,"DO $$ BEGIN RAISE EXCEPTION 'EXPECTED_INACTIVE_FAILURE';END $$;COMMIT;"));assert.notEqual(failed.status,0);assert.match(failed.stderr,/EXPECTED_INACTIVE_FAILURE/);
   assert.equal(sql("SELECT to_regnamespace('licensing') IS NULL;").stdout.trim(),'t');
   const result=sql(wrapped);await writeFile(join(folder,'rehearsal-errors.private.log'),result.stderr);assert.equal(result.status,0,'Ensaio da instalação inativa falhou.');
   const final=sql(settings+'SELECT v->\'data\' FROM ('+snapshot+')q(v);');assert.equal(final.status,0);
   const rows=JSON.parse(final.stdout.trim().split(/\r?\n/).at(-1));assert.ok(baseline.data.every(t=>rows.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)));
   await writeFile(proofFile,JSON.stringify({passed:true,sha256:hash(wrapped),at:new Date().toISOString(),originalRecordsPreserved:true,failedTransactionRolledBack:true}));report.completed=true;
   console.log('PASS: instalação protegida e inativa ensaiada; registros preservados e falha revertida. Nenhum acesso remoto.');
  }finally{call(['stop',restore.container]);}
 }else{
  const proof=JSON.parse(await readFile(proofFile,'utf8'));assert.ok(proof.passed&&proof.sha256===hash(wrapped));
  assert.ok(Date.now()-Date.parse(manifest.at)<24*3600000,'Atualizar backup antes de publicar.');
  const rows=await remote('SELECT v FROM ('+snapshot+')q(v);','preflight');
  const live=rows[0].v;assert.equal(live.securitySha256,baseline.securitySha256,'Esquema mudou: refazer pacote antes de instalar.');
  assert.ok(baseline.data.every(t=>live.data.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)),'Registros mudaram: atualizar backup antes de instalar.');
  // Do not overlap the inventory's read transaction or other active users.
  // This query reads only system catalogs; NOWAIT remains the final race guard.
  let idle;
  for(let attempt=0;attempt<3;attempt++){
   idle=await remote("SELECT count(*) AS busy FROM pg_locks l JOIN pg_class c ON c.oid=l.relation JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN('r','p') AND c.relname<>'spatial_ref_sys' AND l.granted AND l.pid<>pg_backend_pid();",'check-table-availability-'+attempt);
   if(Number(idle[0]?.busy)===0)break;
   if(attempt<2)await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.equal(Number(idle?.[0]?.busy),0,'Tabelas ocupadas: aguardar janela livre antes de publicar.');
  report.productionWriteAttempted=true;await remote(wrapped,'install-inactive',false);
  const verified=await remote("SELECT NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE environment IS NOT NULL OR project_ref IS NOT NULL OR operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS disabled, NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) AS unenforced;",'verify-disabled');
  assert.ok(verified[0]?.disabled&&verified[0]?.unenforced);report.completed=true;report.disabled=true;report.unenforced=true;
  console.log('PASS: estrutura instalada no Supabase real com licenças, cobrança e offline desativados. Registros públicos preservados dentro da transação. Main não alterada.');
 }
}catch(e){report.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(join(folder,'result.json'),JSON.stringify(report,null,2));await writeFile('checks.local/licensing-local/latest-inactive-installation.local.json',JSON.stringify({folder,...report},null,2));}
