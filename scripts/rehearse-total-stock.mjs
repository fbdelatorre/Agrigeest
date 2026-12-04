import {readFile,writeFile}from'node:fs/promises';import{writeFileSync}from'node:fs';import{join}from'node:path';import{spawnSync}from'node:child_process';import{randomBytes}from'node:crypto';import assert from'node:assert/strict';
assert.equal(process.argv[2],'--isolated-only');const pointer='checks.local/licensing-local/latest-total-stock.local.json',s=JSON.parse(await readFile(pointer,'utf8')),index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),manifest=JSON.parse(await readFile(join(index.folder,'manifest.json'),'utf8'));assert.ok(manifest.fullBackupComplete&&manifest.nativeCopyValuesVerified);
const restore=manifest.restore,password=(await readFile(join(restore.folder,'quarantine.env'),'utf8')).split(/\r?\n/).find(l=>l.startsWith('POSTGRES_PASSWORD='))?.slice(18);assert.match(password??'',/^[a-f0-9]{64}$/);
const docker=join(process.env.LOCALAPPDATA,'Programs/DockerDesktop/resources/bin/docker.exe'),database='agrigest_total_stock_'+randomBytes(6).toString('hex'),env={...process.env,PGPASSWORD:password};
function run(args,input,encoding='utf8'){const r=spawnSync(docker,args,{env,input,encoding,windowsHide:true,timeout:120000,maxBuffer:128*1024*1024});if(r.status!==0)writeFileSync(join(s.folder,'rehearsal-error.private.log'),String(r.stderr));assert.equal(r.status,0,'ISOLATED_TOTAL_STOCK_FAILED');return r.stdout;}
const info=JSON.parse(run(['inspect','--format','{{json .}}',restore.container]));assert.equal(info.HostConfig.NetworkMode,'none');assert.equal(Object.keys(info.HostConfig.PortBindings??{}).length,0);run(['start',restore.container]);run(['exec','-e','PGPASSWORD',restore.container,'createdb','-w','-U','supabase_admin','-T','template0',database]);
const dump=run(['exec','-e','PGPASSWORD',restore.container,'pg_dump','-w','-U','supabase_admin','-d',restore.database,'-Fc','--no-owner'],undefined,null);run(['exec','-i','-e','PGPASSWORD',restore.container,'pg_restore','-w','-U','supabase_admin','-d',database,'--single-transaction','--exit-on-error'],dump);
const sql=text=>run(['exec','-i','-e','PGPASSWORD',restore.container,'psql','-X','-w','-qAt','-v','ON_ERROR_STOP=1','-U','supabase_admin','-d',database],text);
// Restore the current deployed definitions into this isolated schema copy first.
sql(await readFile(join(s.folder,'function-definitions.sql'),'utf8'));
const tables=['products','product_lots','operations','inventory_movements','institution_ledger_config','seed_crops','seed_product_crops'];
const snapshot=()=>tables.map(table=>JSON.parse(sql("SELECT coalesce(jsonb_agg(r ORDER BY r::text),'[]') FROM(SELECT "+(table==='products'?"to_jsonb(t)-'archived_at'-'archive_when_empty'":"to_jsonb(t)")+" r FROM public."+table+" t)s;").trim()));
const before=snapshot(),guards=sql("SELECT pg_get_functiondef('public.save_atomic_operation(uuid,jsonb,boolean)'::regprocedure);");
assert.ok(guards.includes("licensing.require_operational('operations',true)"));
sql(await readFile('supabase/migrations/20261204120000_total_product_stock.sql','utf8'));
assert.deepEqual(snapshot(),before,'EXISTING_DATA_CHANGED');assert.equal(sql("SELECT pg_get_functiondef('public.save_atomic_operation(uuid,jsonb,boolean)'::regprocedure);"),guards);
assert.equal(sql("SELECT relrowsecurity FROM pg_class WHERE oid='public.inventory_preferences'::regclass;").trim(),'t');
Object.assign(s,{rehearsed:true,rehearsalDatabase:database,existingRecordsPreserved:true,operationalGuardsPreserved:true});await writeFile(pointer,JSON.stringify(s,null,2));
console.log('PASS: migração aplicada em cópia PostgreSQL sem rede; saldos, lotes, operações, movimentos e culturas preservados; proteções operacionais mantidas.');
