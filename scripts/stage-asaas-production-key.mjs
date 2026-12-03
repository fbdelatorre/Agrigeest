// Installs the validated credential with charging still disabled. No database writes.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const verifying=process.argv[2]==='--verify-staged';assert.ok(verifying||process.argv[2]==='--stage-disabled');
const validation=JSON.parse(readFileSync('checks.local/licensing-local/asaas-production-validation.local.json','utf8'));
assert.ok(validation.keyAccepted&&validation.environment==='production'&&Date.now()-Date.parse(validation.at)<3600000,'RECENT_VALIDATION_REQUIRED');
const source=readFileSync('checks.local/licensing-local/asaas-production.env.local','utf8').replace(/^\uFEFF/,'');
const env={};for(const line of source.split(/\r?\n/)){if(!line.trim()||line.trimStart().startsWith('#'))continue;const at=line.indexOf('=');let value=line.slice(at+1).trim();if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);const name=line.slice(0,at).trim();assert.ok(at>0&&!Object.hasOwn(env,name));env[name]=value;}
assert.equal(env.AGRIGEST_LICENSE_ASAAS_ENV,'production');assert.equal(env.AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION,'false');assert.ok(env.AGRIGEST_LICENSE_ASAAS_API_KEY&&!/\s/.test(env.AGRIGEST_LICENSE_ASAAS_API_KEY));
const project='qnhykflwwihdpahvktmb',cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
const folder=verifying?resolve(process.argv[3]??''):resolve('checks.local/licensing-local/asaas-production-staging-'+Date.now());assert.match(folder.slice(resolve('checks.local/licensing-local').length),/^[\\/]asaas-production-staging-\d+$/);if(!verifying)mkdirSync(folder);
function command(args,label){const r=spawnSync(cli,[...args,'--remote='+project,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:8*1024*1024});writeFileSync(join(folder,label+'.private.json'),r.stdout??'');writeFileSync(join(folder,label+'.private.log'),r.stderr??'');assert.equal(r.status,0,'CLI_STEP_FAILED_'+label);return args[0]==='secrets'&&args[1]==='list'?JSON.parse(r.stdout):null;}
const before=verifying?JSON.parse(readFileSync(join(folder,'before.private.json'),'utf8')):command(['secrets','list'],'before');
const disabledHash=createHash('sha256').update('false').digest('hex');
for(const name of ['AGRIGEST_HOSTED_LICENSING_ENABLED','AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION']){const setting=before.find(s=>s.name===name);assert.equal(setting?.digest??setting?.value,disabledHash,'CHARGING_MUST_REMAIN_DISABLED');}
// CLI versions expose either digest or value (both hashes). Preserve all unrelated hashes.
const keyName='AGRIGEST_LICENSE_ASAAS_API_KEY';assert.ok(!before.some(s=>s.name===keyName),'EXISTING_CREDENTIAL_REQUIRES_RESTORABLE_BACKUP');
if(!verifying){const file=join(folder,'credential.env');writeFileSync(file,keyName+'='+env[keyName]+'\n',{flag:'wx'});command(['secrets','set','--env-file',file,'--yes'],'install-inactive-key');}
const after=command(['secrets','list'],'after');for(const previous of before){const current=after.find(s=>s.name===previous.name);assert.equal(current?.digest??current?.value,previous.digest??previous.value,'UNRELATED_SECRET_CHANGED_'+previous.name);}
assert.equal(after.length,before.length+1);const installed=after.find(s=>s.name===keyName);assert.equal(installed?.digest??installed?.value,createHash('sha256').update(env[keyName]).digest('hex'));
const report={at:new Date().toISOString(),folder,project,credentialStaged:true,otherSecretsPreserved:true,chargingNotEnabled:true,databaseWrites:0,chargesCreated:0};
writeFileSync('checks.local/licensing-local/latest-asaas-production-staging.local.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
