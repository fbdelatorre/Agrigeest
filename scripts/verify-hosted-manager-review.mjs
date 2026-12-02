import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {loadEnv} from 'vite';
assert.equal(process.argv[2],'--read-only');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-platform-manager.local.json','utf8'));
const web=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-manager-review.local.json','utf8'));
assert.ok(state.authorized&&web.published&&web.readOnlyManager);assert.equal(state.project,web.project);
const freeTest=web.freeTestLicense?JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-free-test.local.json','utf8')):null;
if(freeTest){assert.ok(freeTest.rehearsed&&freeTest.remoteDataChanged===false);assert.equal(freeTest.license,web.freeTestLicense);}
const baseline=JSON.parse(await readFile(join(freeTest?.sourceBackup??state.sourceBackup,'source-snapshot.private.json'),'utf8'));
const snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
const file=join(state.folder,'final-manager-snapshot.sql');await writeFile(file,'SELECT v FROM ('+snapshot+')q(v);');
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
const result=spawnSync(cli,['db','query','--remote='+state.project,'--file',file,'--read-only','--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:90000,maxBuffer:64*1024*1024});
await writeFile(join(state.folder,'final-manager-snapshot.output.private.json'),result.stdout??'');assert.equal(result.status,0,'Consulta final incompleta.');
const live=JSON.parse(result.stdout).rows[0].v;
assert.equal(live.securitySha256,baseline.securitySha256,'Estrutura ou políticas mudaram.');
assert.ok(baseline.data.filter(t=>freeTest||!['licensing.events','licensing_private.platform_admins'].includes(t.name)).every(t=>live.data.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)),'Dados mudaram desde a preparação; revisar.');
const config=loadEnv('production',process.cwd(),'VITE_'),key=config.VITE_SUPABASE_ANON_KEY;assert.equal(config.VITE_SUPABASE_URL,'https://'+state.project+'.supabase.co');
for(const name of ['manager_access','admin_accounts']){
 const response=await fetch(config.VITE_SUPABASE_URL+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json','Content-Profile':'licensing'},body:JSON.stringify(name==='admin_accounts'?{p_search:''}:{}),redirect:'error',signal:AbortSignal.timeout(15000)});
 assert.ok([401,403].includes(response.status),'RPC administrativo permitiu acesso anônimo: '+name);await response.body?.cancel();
}
const report={passed:false,originalDataPreserved:true,onlyAdministrativeRoleAndAuditChanged:!freeTest,remoteDataUnchanged:!!freeTest,anonymousBlocked:true,manualMfaPending:!freeTest,manualFreeTestPending:!!freeTest};
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core');let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 for(const viewport of [{width:1366,height:900},{width:390,height:844}]){
  const context=await browser.newContext({viewport});const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(web.url+'/?area=cliente',{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'Acesso administrativo',exact:true}).waitFor();
  assert.equal(await page.getByText('HOMOLOGAÇÃO DO GESTOR · CONSULTA.',{exact:false}).count(),1);
  assert.equal(await page.getByRole('button',{name:'Testar portal do cliente'}).isVisible(),false);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Layout excede a tela.');assert.deepEqual(errors,[]);
  await context.close();
 }
 report.passed=true;report.publishedDesktopAndMobilePassed=true;
 console.log(freeTest?'PASS: preview de cortesia abre em computador/celular; acesso anônimo bloqueado. Estrutura e todos os dados continuam iguais ao backup recente. Concessão real fictícia aguarda o titular.':'PASS: gestor publicado abre em computador/celular; acesso anônimo bloqueado. Estrutura e todos os dados fora do papel administrativo e sua auditoria permanecem iguais ao backup. MFA real aguarda o titular.');
}finally{await browser?.close();await writeFile(join(state.folder,'final-verification.json'),JSON.stringify(report,null,2));}
