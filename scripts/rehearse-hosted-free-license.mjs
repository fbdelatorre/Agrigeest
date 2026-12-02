// Tests the existing canonical grant/revoke RPC only in an isolated backup clone.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {backupFolder,quote} from './production-backup-tools.mjs';
assert.equal(process.argv[2],'--isolated-only');
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder),backup=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.ok(backup.fullBackupComplete&&backup.nativeCopyValuesVerified);
const invite=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-invitation-test.local.json','utf8')),manager=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-platform-manager.local.json','utf8'));
assert.ok(invite.closed&&invite.manualAcceptanceVerified&&manager.authorized);assert.equal(invite.project,backup.sourceProject);assert.equal(manager.project,backup.sourceProject);
for(const id of [invite.license,invite.organization,manager.account])assert.match(id,/^[a-f0-9-]{36}$/i);
const folder=join(root,'free-license-'+randomBytes(6).toString('hex'));await mkdir(folder);
const state={folder,sourceBackup:root,project:backup.sourceProject,license:invite.license,organization:invite.organization,rehearsed:false};
const restore=backup.restore,password=(await readFile(join(restore.folder,'quarantine.env'),'utf8')).split(/\r?\n/).find(line=>line.startsWith('POSTGRES_PASSWORD='))?.slice(18);assert.match(password??'',/^[a-f0-9]{64}$/);
const docker=join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),env={...process.env,PGPASSWORD:password};
const call=(args,input)=>spawnSync(docker,args,{input,env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:64*1024*1024});
try{
 assert.equal(call(['start',restore.container]).status,0);
 const info=JSON.parse(call(['inspect','--format','{{json .}}',restore.container]).stdout);assert.equal(info.HostConfig.NetworkMode,'none');assert.equal(Object.keys(info.HostConfig.PortBindings??{}).length,0);
 let ready=false;for(let attempt=0;attempt<40;attempt++){if(call(['exec','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',restore.database,'-c','SELECT 1;']).status===0){ready=true;break;}await new Promise(resolve=>setTimeout(resolve,250));}assert.ok(ready);
 const db='agrigest_free_test_'+randomBytes(6).toString('hex'),dump=spawnSync(docker,['exec','-e','PGPASSWORD',restore.container,'pg_dump','-w','-U','supabase_admin','-d',restore.database,'--format=custom'],{env,windowsHide:true,maxBuffer:64*1024*1024});assert.equal(dump.status,0);
 assert.equal(call(['exec','-e','PGPASSWORD',restore.container,'createdb','-w','-U','supabase_admin','-T','template0',db]).status,0);
 assert.equal(spawnSync(docker,['exec','-i','-e','PGPASSWORD',restore.container,'pg_restore','-w','-U','supabase_admin','-d',db,'--single-transaction','--exit-on-error'],{input:dump.stdout,env,windowsHide:true}).status,0);
 const execute=sql=>call(['exec','-i','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1'],sql);
 const eligible=execute(`SELECT EXISTS(SELECT 1 FROM licensing_private.organizations o JOIN licensing.licenses l ON l.id=o.license_id WHERE o.id=${quote(invite.organization)} AND l.id=${quote(invite.license)} AND o.operational_institution_id IS NULL AND l.institution_id IS NULL AND l.amount_minor=0 AND l.status='pending' AND NOT l.test_mode AND NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments e WHERE e.organization_id=o.id));`);assert.equal(eligible.status,0);assert.equal(eligible.stdout.trim(),'t','Licença fictícia não está isolada/pendente.');
 const test=execute((await readFile('tests/hosted-free-license.sql','utf8')).replaceAll('__MANAGER__',manager.account).replaceAll('__LICENSE__',invite.license));await writeFile(join(folder,'sql-test.private.log'),test.stdout+test.stderr);assert.equal(test.status,0,'Ensaio da cortesia falhou.');
 const source=JSON.parse(await readFile(join(root,'source-snapshot.private.json'),'utf8')),context=JSON.parse(await readFile(join(root,'source-query-context.private.json'),'utf8')),snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
 const settings=[['search_path',context.search_path],['TimeZone',context.timezone],['DateStyle',context.date_style],['extra_float_digits',context.extra_float_digits]].map(([k,v])=>'SELECT set_config('+quote(k)+','+quote(v)+',true);').join('');
 const after=execute('BEGIN;'+settings+'SELECT v FROM ('+snapshot+')q(v);ROLLBACK;');assert.equal(after.status,0);const live=JSON.parse(after.stdout.trim().split(/\r?\n/).at(-1));assert.equal(live.securitySha256,source.securitySha256);assert.deepEqual(live.data,source.data);
 Object.assign(state,{rehearsed:true,publicDataPreserved:true,controlsDisabled:true,canonicalGrantAndRevokePassed:true,idempotencyAndAuditPassed:true,mfaAndOtherUserBlocked:true,remoteDataChanged:false});
 console.log('PASS: cortesia concedida/retirada no ensaio isolado, sem cobrança ou acesso agrícola; repetição idempotente, histórico, MFA e outra conta conferidos. Todos os dados restaurados permanecem iguais após rollback.');
}catch(error){state.failure=error.message;console.error('FAIL: '+error.message);process.exitCode=1;}
finally{call(['stop',restore.container]);await writeFile(join(folder,'state.json'),JSON.stringify(state,null,2));await writeFile('checks.local/licensing-local/latest-hosted-free-test.local.json',JSON.stringify(state,null,2));}

