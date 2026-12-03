// Provider configuration only. Never creates charges or enables billing.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {protectBackupFolder} from './production-backup-tools.mjs';
const mode=process.argv[2];assert.ok(['--inspect','--create-disabled'].includes(mode));
const project='qnhykflwwihdpahvktmb',target='https://'+project+'.supabase.co/functions/v1/asaas-webhook';
function parse(source){const env={};for(const line of source.replace(/^\uFEFF/,'').split(/\r?\n/)){if(!line.trim()||line.trimStart().startsWith('#'))continue;const at=line.indexOf('=');assert.ok(at>0);const name=line.slice(0,at).trim();assert.ok(!Object.hasOwn(env,name));let value=line.slice(at+1).trim();if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);env[name]=value;}return env;}
const settings=parse(await readFile('checks.local/licensing-local/asaas-production.env.local','utf8'));
assert.equal(settings.AGRIGEST_LICENSE_ASAAS_ENV,'production');assert.equal(settings.AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION,'false');
const key=settings.AGRIGEST_LICENSE_ASAAS_API_KEY;assert.ok(key&&!/\s/.test(key)&&!key.startsWith('$aact_hmlg_'));
const hosted=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-functions.local.json','utf8'));assert.equal(hosted.project,project);
const server=parse(await readFile(join(hosted.folder,'server-secrets.env'),'utf8')),token=server.AGRIGEST_LICENSE_ASAAS_WEBHOOK_TOKEN;
assert.match(token??'',/^\S{32,255}$/);assert.notEqual(token,key);
const folder=resolve('checks.local/production-backup-2026-11-26',randomBytes(6).toString('hex'));await mkdir(folder);protectBackupFolder(folder);
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
const result=spawnSync(cli,['secrets','list','--remote='+project,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:120000});
assert.equal(result.status,0,'SERVER_SECRET_CHECK_FAILED');const secrets=JSON.parse(result.stdout);
const sha=v=>createHash('sha256').update(v).digest('hex');
for(const [name,value] of Object.entries({AGRIGEST_LICENSE_ASAAS_WEBHOOK_TOKEN:token,AGRIGEST_LICENSE_ASAAS_API_KEY:key,AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION:'false',AGRIGEST_HOSTED_LICENSING_ENABLED:'false'})){const item=secrets.find(s=>s.name===name);assert.equal(item?.digest??item?.value,sha(value),'SERVER_CONFIGURATION_MISMATCH_'+name);}
await writeFile(join(folder,'server-secrets-metadata.private.json'),JSON.stringify(secrets));
async function api(method,path,body){let response;try{response=await fetch('https://api.asaas.com/v3'+path,{method,headers:{access_token:key,'User-Agent':'AgriGest-Licensing/1.0','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw Error('PROVIDER_CONNECTION_UNCERTAIN_REINSPECT_BEFORE_RETRY');}const data=await response.json().catch(()=>null);if(!response.ok){const codes=(data?.errors??[]).map(e=>e.code).filter(c=>typeof c==='string'&&/^[a-z_]{1,70}$/.test(c));throw Error('PROVIDER_HTTP_'+response.status+'_'+codes.join('_'));}return data;}
const before=await api('GET','/webhooks?limit=100&offset=0');assert.ok(Array.isArray(before?.data)&&!before.hasMore,'COMPLETE_WEBHOOK_LIST_REQUIRED');await writeFile(join(folder,'webhooks-before.private.json'),JSON.stringify(before,null,2));
const existing=before.data.filter(w=>w.url===target);assert.ok(existing.length<=1,'DUPLICATE_TARGET_WEBHOOKS_REQUIRE_REVIEW');
const events=['CHECKOUT_CREATED','CHECKOUT_PAID','CHECKOUT_CANCELED','CHECKOUT_EXPIRED','SUBSCRIPTION_CREATED','SUBSCRIPTION_UPDATED','SUBSCRIPTION_INACTIVATED','SUBSCRIPTION_DELETED','PAYMENT_CREATED','PAYMENT_UPDATED','PAYMENT_CONFIRMED','PAYMENT_RECEIVED','PAYMENT_OVERDUE','PAYMENT_DELETED','PAYMENT_RESTORED','PAYMENT_REFUNDED','PAYMENT_PARTIALLY_REFUNDED','PAYMENT_REFUND_IN_PROGRESS','PAYMENT_REFUND_DENIED','PAYMENT_RECEIVED_IN_CASH_UNDONE','PAYMENT_CHARGEBACK_REQUESTED','PAYMENT_CHARGEBACK_DISPUTE','PAYMENT_AWAITING_CHARGEBACK_REVERSAL','PAYMENT_CREDIT_CARD_CAPTURE_REFUSED','PAYMENT_DUNNING_RECEIVED'];
const report={at:new Date().toISOString(),project,folder,mode,existingWebhooks:before.data.length,targetExists:existing.length===1,serverTokenMatched:true,billingDisabled:true,chargesCreated:0};
if(mode==='--create-disabled'){
 assert.equal(existing.length,0,'TARGET_EXISTS_REVIEW_INSTEAD_OF_RECREATE');
 const config={name:'AgriGest - Licencas - Producao',url:target,email:'fabricio.grupodelatorre@gmail.com',enabled:false,interrupted:false,apiVersion:3,authToken:token,sendType:'SEQUENTIALLY',events};
 await writeFile(join(folder,'intended-webhook.private.json'),JSON.stringify(config,null,2),{flag:'wx'});
 await writeFile(join(folder,'creation-started.private.json'),JSON.stringify({at:new Date().toISOString(),target}));
 const created=await api('POST','/webhooks',config);assert.match(created?.id??'',/^[a-zA-Z0-9_-]+$/);await writeFile(join(folder,'created-webhook.private.json'),JSON.stringify(created,null,2));
 const after=await api('GET','/webhooks?limit=100&offset=0');await writeFile(join(folder,'webhooks-after.private.json'),JSON.stringify(after,null,2));assert.ok(!after.hasMore);assert.equal(after.data.length,before.data.length+1);
 const current=after.data.find(w=>w.id===created.id);assert.ok(current);for(const field of ['name','url','email','enabled','interrupted','apiVersion','sendType'])assert.equal(current[field],config[field],'CREATED_CONFIG_MISMATCH_'+field);assert.deepEqual([...current.events].sort(),[...events].sort());if(current.authToken)assert.equal(current.authToken,token);
 for(const previous of before.data)assert.deepEqual(after.data.find(w=>w.id===previous.id),previous,'UNRELATED_WEBHOOK_CHANGED');
 Object.assign(report,{created:true,enabled:false,configurationVerified:true,unrelatedWebhooksPreserved:true,eventCount:events.length});
}
await writeFile(join(folder,'report.json'),JSON.stringify(report,null,2));await writeFile('checks.local/licensing-local/latest-asaas-webhook.local.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
