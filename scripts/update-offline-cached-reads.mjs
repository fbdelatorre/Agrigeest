// Narrow, reversible permission change. No business records are written.
import {readFile,writeFile,mkdir,cp} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const mode=process.argv[2];assert.ok(['--prepare','--rehearse','--publish','--verify'].includes(mode));
const folder=resolve('checks.local/licensing-local/offline-read-2026-12-02'),state=JSON.parse(await readFile('checks.local/licensing-local/latest-controlled-activation.local.json','utf8'));
assert.ok(state.activated&&state.verified);assert.equal(state.project,'qnhykflwwihdpahvktmb');
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe'),sha=v=>createHash('sha256').update(v).digest('hex');
async function command(args,label){const r=spawnSync(cli,[...args,'--remote='+state.project,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:64*1024*1024});await writeFile(join(folder,label+'.output.private.json'),r.stdout??'');await writeFile(join(folder,label+'.errors.private.log'),r.stderr??'');assert.equal(r.status,0,'Etapa incompleta: '+label);return r.stdout;}
if(mode==='--prepare'){
 const before=JSON.parse(await readFile(join(folder,'function-before.private.json'),'utf8')).rows[0].definition;
 const old="ELSE module IN ('areas','monitoring','recommendations','rainfall') END",next="ELSE module IN ('areas','monitoring','recommendations','rainfall','inventory','operations') END";
 assert.equal(before.split(old).length,2);const after=before.replace(old,next);assert.equal(after.replace(next,old),before);
 const snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
 const guard=`DO $$ BEGIN IF encode(sha256(convert_to(pg_get_functiondef('licensing.operational_offline_authorization(uuid,uuid,text)'::regprocedure),'UTF8')),'hex')<>'${sha(before)}' THEN RAISE EXCEPTION 'FUNCTION_CHANGED';END IF;END $$;`;
 const body=`BEGIN ISOLATION LEVEL REPEATABLE READ;SET LOCAL lock_timeout='3s';SET LOCAL statement_timeout='60s';${guard}
 CREATE TEMP TABLE offline_read_before AS SELECT v->'data' AS data FROM (${snapshot}) s(v);
 ${after};
 DO $$ DECLARE current_data jsonb;BEGIN SELECT v->'data' INTO current_data FROM (${snapshot}) s(v);IF current_data<>(SELECT data FROM offline_read_before) THEN RAISE EXCEPTION 'RECORDS_CHANGED';END IF;END $$;
 NOTIFY pgrst,'reload schema';`;
 await writeFile(join(folder,'rehearse.private.sql'),body+'ROLLBACK;');await writeFile(join(folder,'apply.private.sql'),body+'COMMIT;');
 await writeFile(join(folder,'return.private.sql'),'BEGIN;'+before+";NOTIFY pgrst,'reload schema';COMMIT;");
 await mkdir(join(folder,'edge/supabase/functions'),{recursive:true});
 for(const name of ['offline-authorization','_shared'])await cp(join('licensing-server-local/supabase/functions',name),join(folder,'edge/supabase/functions',name),{recursive:true});
 await writeFile(join(folder,'edge/supabase/config.toml'),'project_id="agrigest-offline-read-update"\n[functions.offline-authorization]\nverify_jwt=false\n');
 await writeFile(join(folder,'change.json'),JSON.stringify({prepared:true,beforeSha256:sha(before),afterSha256:sha(after),writePermissionsUnchanged:true,recordsWritten:false}));
 console.log('PASS: alteração restrita a duas permissões de leitura; função anterior e retorno preservados.');
}else{
 const report=JSON.parse(await readFile(join(folder,'change.json'),'utf8'));
 if(mode==='--verify'){
  assert.ok(report.published);const file=join(folder,'verify.sql');await writeFile(file,"SELECT encode(sha256(convert_to(pg_get_functiondef('licensing.operational_offline_authorization(uuid,uuid,text)'::regprocedure),'UTF8')),'hex') AS hash;");
  const current=JSON.parse(await command(['db','query','--file',file,'--read-only'],'verify-function')).rows[0];assert.equal(current.hash,report.afterSha256);
  const url='https://'+state.project+'.supabase.co/functions/v1/offline-authorization';
  const response=await fetch(url,{method:'OPTIONS',headers:{Origin:'https://localhost','Access-Control-Request-Headers':'authorization,apikey,content-type,x-agrigest-institution-id'},signal:AbortSignal.timeout(15000)});assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),'https://localhost');await response.body?.cancel();
  report.verified=true;console.log('PASS: definição publicada conferida e preflight nativo Android disponível.');
 }
 else if(mode==='--rehearse'){await command(['db','query','--file',join(folder,'rehearse.private.sql'),'--yes'],'rehearse');report.rehearsed=true;console.log('PASS: função compilada em transação revertida; hashes de todos os registros preservados.');}
 else{assert.ok(report.rehearsed&&!report.published);await command(['functions','deploy','offline-authorization','--workdir',join(folder,'edge'),'--use-api','--no-verify-jwt','--yes'],'deploy-offline-only');report.edgePublished=true;await writeFile(join(folder,'change.json'),JSON.stringify(report));await command(['db','query','--file',join(folder,'apply.private.sql'),'--yes'],'apply-read-permissions');report.published=true;report.recordsPreserved=true;console.log('PASS: leitura offline de estoque/operações publicada; gravações e dados existentes preservados.');}
 await writeFile(join(folder,'change.json'),JSON.stringify(report,null,2));
}
