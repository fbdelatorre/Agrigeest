// Instala o perfil comercial somente em outra base do contêiner de quarentena.
import {spawnSync} from 'node:child_process';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {join,resolve,sep} from 'node:path';import {randomBytes,createHash} from 'node:crypto';import assert from 'node:assert/strict';
if(process.argv[2]!=='--isolated-only')throw Error('Use --isolated-only.');
const source=JSON.parse(await readFile('checks.local/licensing-local/latest-production-migration-rehearsal.local.json','utf8'));
if(!source.completed||!/^agrigest_restore_prod_[a-f0-9]{12}$/.test(source.container)||!/^agrigest_licensing_pilot_[a-f0-9]{12}$/.test(source.database)||!resolve(source.folder).startsWith(resolve('checks.local/production-backup-2026-11-26')+sep))throw Error('Origem isolada verificada obrigatória.');
const pointer=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),manifest=JSON.parse(await readFile(join(pointer.folder,'manifest.json'),'utf8'));assert.equal(manifest.restore.container,source.container);
const secret=await readFile(join(manifest.restore.folder,'quarantine.env'),'utf8'),password=secret.split(/\r?\n/).find(l=>l.startsWith('POSTGRES_PASSWORD='))?.slice(18);assert.match(password??'',/^[a-f0-9]{64}$/);
const job=randomBytes(6).toString('hex'),database='agrigest_commercial_test_'+job,folder=join(pointer.folder,'commercial-'+job);await mkdir(folder);
const docker=join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),env={...process.env,PGPASSWORD:password,PGOPTIONS:'-c statement_timeout=45000 -c lock_timeout=5000'};
let phase='isolation',report={at:new Date().toISOString(),database,container:source.container,productionTouched:false,pilotChanged:false,completed:false,tests:[]};
const run=(args,input,encoding='utf8',allow=false)=>{const r=spawnSync(docker,args,{env,input,encoding,windowsHide:true,timeout:90000,maxBuffer:256*1024*1024});if(r.status!==0&&!allow){writeFile(join(folder,'error.private.log'),r.stderr??'');throw Error('Falha em '+phase);}return r;};
const cmd=(db,args,input,encoding='utf8',allow=false)=>{assert.ok([source.database,database].includes(db));return run(['exec','-i','-e','PGPASSWORD','-e','PGOPTIONS',source.container,...args,'-U','supabase_admin','-d',db],input,encoding,allow);};
const sql=(text,allow=false)=>cmd(database,['psql','-X','-w','-qAt','-v','ON_ERROR_STOP=1'],text,'utf8',allow);
const snapshot=await readFile('licensing-server-local/release/snapshot.sql','utf8'),inventory=db=>JSON.parse(cmd(db,['psql','-X','-w','-qAt','-v','ON_ERROR_STOP=1'],'BEGIN READ ONLY;'+snapshot+'ROLLBACK;').stdout.trim().split(/\r?\n/).at(-1));
const same=(a,b)=>JSON.stringify(a.data)===JSON.stringify(b.data)&&a.securitySha256===b.securitySha256;
try{
 const i=JSON.parse(run(['inspect','--format','{{json .}}',source.container]).stdout);assert.equal(i.HostConfig.NetworkMode,'none');assert.equal(Object.keys(i.HostConfig.PortBindings??{}).length,0);assert.equal(i.Config.Labels?.['agrigest.restore.job'],source.container.slice(-12));
 run(['start',source.container]);let ready=false;for(let n=0;n<120;n++){if(cmd(source.database,['psql','-X','-w','-qAt','-c','SELECT 1;'],undefined,'utf8',true).status===0){ready=true;break;}await new Promise(r=>setTimeout(r,250));}assert.ok(ready);
 const original=inventory(source.database);phase='clone';const dump=cmd(source.database,['pg_dump','-w','--format=custom'],undefined,null).stdout;assert.ok(dump.length>1000);await writeFile(join(folder,'before-commercial.dump'),dump,{flag:'wx'});report.backupSha256=createHash('sha256').update(dump).digest('hex');
 run(['exec','-e','PGPASSWORD',source.container,'createdb','-w','-U','supabase_admin','-T','template0','-O','supabase_admin',database]);cmd(database,['pg_restore','-w','--single-transaction','--exit-on-error'],dump);const baseline=inventory(database);assert.ok(same(original,baseline));
 const file='licensing-server-local/commercial/runtime-profile.sql',migration=await readFile(file,'utf8');report.migrationSha256=createHash('sha256').update(migration).digest('hex');assert.match(migration,/COMMIT;\s*$/);
 phase='atomic-failure';const failed=sql(migration.replace(/COMMIT;\s*$/,()=>"DO $$ BEGIN RAISE EXCEPTION 'EXPECTED_COMMERCIAL_PROFILE_FAILURE';END $$;COMMIT;"),true);await writeFile(join(folder,'expected-failure.private.log'),failed.stdout+failed.stderr);assert.notEqual(failed.status,0);assert.match(failed.stderr,/EXPECTED_COMMERCIAL_PROFILE_FAILURE/);assert.ok(same(baseline,inventory(database)));report.failedMigrationRolledBack=true;
 phase='profile';sql(migration);const migrated=inventory(database);assert.ok(baseline.data.every(s=>{const t=migrated.data.find(x=>x.name===s.name);return t&&t.rows===s.rows&&t.sha256===s.sha256;}));report.originalRecordsPreserved=true;report.originalTables=baseline.data.length;
 phase='idempotency';sql(migration);assert.ok(same(migrated,inventory(database)));report.reapplicationPreservedDataAndSecurity=true;
 const profileFunctions=migrated.security.functions.filter(f=>/^licensing(?:_private)?\./.test(f.name));assert.equal(profileFunctions.filter(f=>/LOCAL_PILOT_REQUIRED|LOCAL_PILOT_DATABASE_REQUIRED|TEAM_SANDBOX_ONLY|DEVICE_STAGE_SANDBOX_ONLY|PILOT_COMPLIMENTARY_ONLY/.test(f.definition)).length,0);report.localOnlyFunctionGuards=0;
 phase='tests';for(const file of ['tests/licensing-operational-pilot.sql','tests/commercial-runtime-profile.sql']){
  let text=await readFile(file,'utf8');assert.match(text,/ROLLBACK;\s*$/);
  if(file.endsWith('licensing-operational-pilot.sql')){
   const oldGuard="IF current_database()!~'^agrigest_licensing_pilot_[a-f0-9]{12}$'";
   assert.ok(text.includes(oldGuard));
   text=text.replace(oldGuard,()=>"IF current_database()!~'^agrigest_commercial_test_[a-f0-9]{12}$'");
   text=text.replace(/^BEGIN;/m,"BEGIN;UPDATE licensing_private.backend_configuration SET environment='sandbox',project_ref='aaaaaaaaaaaaaaaaaaaa',operational_enabled=true,billing_enabled=true,offline_enabled=true;");
  }
  const started=Date.now(),result=sql(text,true);await writeFile(join(folder,file.split('/').at(-1)+'.private.log'),result.stdout+result.stderr);const passed=result.status===0;report.tests.push({file,passed,durationMs:Date.now()-started});assert.ok(passed,'Suíte falhou: '+file);assert.ok(same(migrated,inventory(database)),'A suíte deixou dados ou permissões.');
 }
 phase='preservation';assert.ok(same(original,inventory(source.database)));report.sourcePreserved=true;report.configurationDisabled=true;report.completed=true;await writeFile(join(folder,'commercial-snapshot.private.json'),JSON.stringify(migrated));await writeFile('checks.local/licensing-local/latest-commercial-rehearsal.local.json',JSON.stringify({folder,database,container:source.container,completed:true},null,2));console.log('PASS: perfil comercial ensaiado; '+report.originalTables+' tabelas preservadas, falha revertida, reaplicação e 2 suítes aprovadas. Produção continua desativada.');
}catch(e){report.phase=phase;report.failure=e.message;console.error('FAIL: '+phase+'. Produção e piloto não foram acessados ou substituídos.');process.exitCode=1;}
finally{report.stopped=run(['stop',source.container],undefined,'utf8',true).status===0;await writeFile(join(folder,'result.json'),JSON.stringify(report,null,2));}
