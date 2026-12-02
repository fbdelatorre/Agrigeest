// Draft-only publication of the management review client. No production deploy.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
assert.ok(['--draft-only','--draft-app-only','--draft-controlled-only','--draft-operations-only'].includes(process.argv[2]));const controlled=process.argv[2]==='--draft-controlled-only',application=process.argv[2]==='--draft-app-only',operations=process.argv[2]==='--draft-operations-only';
const pointer=operations?'checks.local/licensing-local/latest-manager-operations.local.json':controlled?'checks.local/licensing-local/latest-controlled-client.local.json':'checks.local/licensing-local/latest-hosted-'+(application?'application':'manager')+'-review.local.json',state=JSON.parse(await readFile(pointer,'utf8'));assert.ok(state.prepared&&(operations?state.operationsManager&&state.billingEnabled===false:controlled?state.controlledClient&&state.mainRollout===false:application?state.applicationReview&&state.readOnly:state.readOnlyManager)&&state.publicCredentialsOnly&&!state.published&&!state.deployId);
const browser=JSON.parse(await readFile(join(state.folder,'browser-result.json'),'utf8'));assert.ok(browser.passed);
if(operations){assert.ok(browser.mfaAndUnauthorizedDenied&&browser.createGrantRevokeAndHistory&&browser.pricesConfiguredWithoutBilling&&browser.paidContractConversionHidden);const backend=JSON.parse(await readFile(join(state.folder,'backend-result.json'),'utf8'));assert.ok(backend.passed&&backend.recordsAndSecurityPreserved&&backend.productionTouched===false);}
if(application)assert.ok(browser.writesBlocked&&browser.queuePreserved&&browser.offlineShell);
if(controlled)assert.ok(browser.sameOriginServiceWorkerUpgrade&&browser.sessionAndQueuePreserved&&browser.noDuplicateAfterReload&&browser.returnToBlockedStatePreservedData);
if(state.ownerReviewLicense)assert.ok(browser.ownerReviewPassed&&browser.otherAccountBlocked&&browser.noMutationControls);
if(state.freeTestLicense){assert.ok(browser.onlyFictitiousLicenseControls&&browser.grantRevokeAndHistoryPassed);const test=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-free-test.local.json','utf8'));assert.ok(test.rehearsed&&test.remoteDataChanged===false);assert.equal(test.license,state.freeTestLicense);}
const token=(await readFile('checks.local/licensing-local/netlify-auth.local.txt','utf8')).trim();assert.ok(token.length>20&&!/\s/.test(token));
const files={};for(const file of state.files){const bytes=await readFile(join(state.dist,file.name));assert.equal(createHash('sha256').update(bytes).digest('hex'),file.sha256);files['/'+file.name]=file.sha1;}
async function request(path,options={}){const response=await fetch('https://api.netlify.com/api/v1'+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},redirect:'error',signal:AbortSignal.timeout(30000)});if(!response.ok){await response.body?.cancel();throw Error('Netlify não concluiu a etapa (HTTP '+response.status+').');}return response.status===204?null:response.json();}
try{
 const before=await request('/sites/agrigeest.netlify.app');assert.equal(before.name,'agrigeest');assert.ok(before.published_deploy?.id);state.productionDeployBefore=before.published_deploy.id;
 const deploy=await request('/sites/'+before.id+'/deploys?draft=true',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft:true,files})});assert.equal(deploy.site_id,before.id);assert.match(deploy.id,/^[a-f0-9]{24}$/);state.deployId=deploy.id;await writeFile(pointer,JSON.stringify(state,null,2));
 for(const hash of deploy.required??[]){const file=state.files.find(f=>f.sha1===hash);assert.ok(file);await request('/deploys/'+deploy.id+'/files/'+file.name.split('/').map(encodeURIComponent).join('/'),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:await readFile(join(state.dist,file.name))});}
 assert.equal((deploy.required_functions??[]).length,0);let ready;
 for(let attempt=0;attempt<30;attempt++){const result=await request('/deploys/'+deploy.id);if(result.state==='ready'){ready=result;break;}assert.notEqual(result.state,'error');await new Promise(resolve=>setTimeout(resolve,500));}assert.ok(ready);
 const url=new URL(ready.deploy_ssl_url??ready.deploy_url);assert.equal(url.protocol,'https:');assert.match(url.hostname,/^[a-f0-9]{24}--agrigeest\.netlify\.app$/);
 const after=await request('/sites/'+before.id);assert.equal(after.published_deploy?.id,before.published_deploy.id);
 state.url=url.origin;state.published=true;state.productionUnchanged=true;delete state.failure;
 console.log('PASS: '+(controlled?'cliente de piloto':'consulta')+' publicado em '+state.url+'. Site principal preservado; '+(controlled?'escrita depende da ativação e das permissões no servidor.':application?'PWA separado com bloqueio de gravações.':state.ownerReviewLicense?'acesso restrito ao proprietário no servidor.':'acesso administrativo protegido por MFA no servidor.'));
}catch(e){state.failure=e.message;console.error('FAIL: '+e.message);process.exitCode=1;}
finally{await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(state.folder,'deploy-result.json'),JSON.stringify(state,null,2));}
