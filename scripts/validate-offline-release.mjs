// Runs only fictitious in-process database tests and an intercepted browser.
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
assert.equal(process.argv[2],'--isolated-only');
const folder=resolve('checks.local/licensing-local','offline-validation-'+randomBytes(6).toString('hex'));await mkdir(folder,{recursive:true});
const report={at:new Date().toISOString(),passed:false,productionTouched:false,nativeSqliteRetested:false,steps:[]};
async function run(name,args,timeout){const r=spawnSync(process.execPath,args,{encoding:'utf8',windowsHide:true,timeout,maxBuffer:16*1024*1024});await writeFile(join(folder,name+'.log'),(r.stdout??'')+(r.stderr??''));report.steps.push({name,passed:r.status===0});assert.equal(r.status,0,'Verificação incompleta: '+name+'; consulte '+folder);console.log('PASS: '+name);}
try{
 await run('permissions-stock-and-records',['--test','tests/writes.test.mjs','tests/offline-backend.test.mjs','tests/offline-grant.test.mjs','tests/device-approval.test.mjs','tests/license-devices.test.mjs','tests/license-teams.test.mjs','tests/member-removal.test.mjs','tests/monitoring-stages.test.mjs','tests/client-transition.test.mjs'],120000);
 await run('member-removal-browser',['tests/member-removal.browser.mjs'],120000);
 await run('licensed-offline-browser',['tests/licensed-offline-cycle.browser.mjs'],120000);
 report.passed=true;
 console.log('PASS: validação offline isolada concluída; banco real não acessado.');
}catch(error){report.failure=error.message;process.exitCode=1;console.error(error.message);}
finally{await writeFile(join(folder,'result.json'),JSON.stringify(report,null,2));await writeFile('checks.local/licensing-local/latest-offline-validation.local.json',JSON.stringify({folder,...report},null,2));}
