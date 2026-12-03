import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {holdHostedLicensing,inactiveHostedHandler,licensingServerValue} from '../licensing-server-local/supabase/functions/_shared/hostedGate.mjs';
const project='a'.repeat(20),env=values=>name=>values[name];
test('hosted licensing requires explicit enablement and matching project; local pilot remains available',()=>{
 const values={SUPABASE_URL:`https://${project}.supabase.co`,AGRIGEST_PROJECT_REF:project};
 assert.equal(holdHostedLicensing(env(values)),true);
 assert.equal(holdHostedLicensing(env({...values,AGRIGEST_HOSTED_LICENSING_ENABLED:'true'})),false);
 assert.equal(holdHostedLicensing(env({...values,AGRIGEST_HOSTED_LICENSING_ENABLED:'true',AGRIGEST_PROJECT_REF:'b'.repeat(20)})),true);
 assert.equal(holdHostedLicensing(env({SUPABASE_URL:'http://kong:8000'})),false);
 assert.equal(holdHostedLicensing(env({})),true);
 const invitationOnly={...values,AGRIGEST_HOSTED_TEAM_INVITES_ENABLED:'true'};
 assert.equal(holdHostedLicensing(env(invitationOnly),'team-invite'),false);
 assert.equal(holdHostedLicensing(env(invitationOnly)),true);
 const offlineOnly={...values,AGRIGEST_HOSTED_OFFLINE_ENABLED:'true'};
 assert.equal(holdHostedLicensing(env(offlineOnly),'offline'),false);
 assert.equal(holdHostedLicensing(env(offlineOnly)),true);
 assert.equal(holdHostedLicensing(env(offlineOnly),'team-invite'),true);
 const reconciliationOnly={...values,AGRIGEST_HOSTED_RECONCILIATION_ENABLED:'true'};
 assert.equal(holdHostedLicensing(env(reconciliationOnly),'reconciliation'),false);
 assert.equal(holdHostedLicensing(env(reconciliationOnly)),true);
 assert.equal(holdHostedLicensing(env(reconciliationOnly),'offline'),true);
 assert.equal(holdHostedLicensing(env(reconciliationOnly),'team-invite'),true);
});
test('inactive endpoint refuses operations and foreign origins without returning credentials',async()=>{
 const request=(method,origin)=>new Request('https://edge.example.test',{method,headers:origin?{Origin:origin}:{}});
 assert.equal((await inactiveHostedHandler(request('POST','https://foreign.test'))).status,403);
 assert.equal((await inactiveHostedHandler(request('GET'))).status,405);
 const preflight=await inactiveHostedHandler(request('OPTIONS','https://agrigeest.netlify.app'));assert.equal(preflight.status,204);
 const denied=await inactiveHostedHandler(request('POST','https://agrigeest.netlify.app'));assert.equal(denied.status,503);assert.deepEqual(await denied.json(),{error:'LICENSING_NOT_ENABLED'});
 assert.equal(denied.headers.get('Cache-Control'),'no-store');
});
test('hosted provider credentials never reuse secrets belonging to other project functions',()=>{
 const values={SUPABASE_URL:`https://${project}.supabase.co`,RESEND_API_KEY:'existing-invites-key',AGRIGEST_LICENSE_RESEND_API_KEY:'new-licensing-key'};
 assert.equal(licensingServerValue(env(values),'RESEND_API_KEY'),'new-licensing-key');
 assert.equal(licensingServerValue(env({...values,AGRIGEST_LICENSE_RESEND_API_KEY:undefined}),'RESEND_API_KEY'),undefined);
 assert.equal(licensingServerValue(env({...values,SUPABASE_URL:'http://kong:8000'}),'RESEND_API_KEY'),'existing-invites-key');
});
test('all six entrypoints start behind the disabled gate without provider keys or network access',async()=>{
 const require=createRequire(import.meta.url),{build}=require('esbuild');
 const previous=globalThis.Deno,previousFetch=globalThis.fetch;let handler;
 globalThis.Deno={env:{get:env({SUPABASE_URL:`https://${project}.supabase.co`,AGRIGEST_PROJECT_REF:project,AGRIGEST_HOSTED_LICENSING_ENABLED:'false'})},serve:value=>{handler=value;}};
 globalThis.fetch=()=>{throw Error('Unexpected network request');};
 try{
  for(const name of ['asaas-webhook','asaas-checkout','asaas-check-payment','asaas-reconcile','team-invite','offline-authorization']){
   handler=undefined;
   const result=await build({entryPoints:[`licensing-server-local/supabase/functions/${name}/index.ts`],bundle:true,format:'esm',platform:'neutral',target:'es2022',write:false});
   await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text+'\n// '+name).toString('base64'));
   assert.equal(typeof handler,'function',name);
   const response=await handler(new Request('https://edge.example.test',{method:'POST'}));assert.equal(response.status,503,name);assert.deepEqual(await response.json(),{error:'LICENSING_NOT_ENABLED'});
  }
 }finally{globalThis.Deno=previous;globalThis.fetch=previousFetch;}
});
