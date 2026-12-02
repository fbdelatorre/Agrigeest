// Real deployed form/SDK/Edge CORS, fake local identity. Server must reject JWT.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-invitation-test.local.json','utf8')),web=JSON.parse(await readFile('checks.local/licensing-local/latest-auth-web.local.json','utf8'));
assert.ok(state.invitationTestEnabled&&web.published&&web.authRedirectsConfigured);
const actor=randomUUID(),part=value=>Buffer.from(JSON.stringify(value)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;
const token=part({alg:'HS256',typ:'JWT'})+'.'+part({sub:actor,exp,role:'authenticated',aud:'authenticated',session_id:randomUUID()})+'.c2lnbmF0dXJl';
const session={access_token:token,refresh_token:'invalid-cors-probe',expires_at:exp,expires_in:3600,token_type:'bearer',user:{id:actor,email:'cors-probe@example.test',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString(),identities:[]}};
let browser;const report={passed:false,realAccountUsed:false,expectedInvitationCreated:false};
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 const context=await browser.newContext(),errors=[];
 await context.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:'sb-'+state.project+'-auth-token',value:session});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());if(url.origin===web.url)return route.continue();
  assert.equal(url.hostname,state.project+'.supabase.co');
  if(url.pathname==='/functions/v1/team-invite')return route.continue();
  if(url.pathname==='/rest/v1/rpc/workspace_home'){
   const headers={'Access-Control-Allow-Origin':web.url,'Access-Control-Allow-Headers':request.headers()['access-control-request-headers']??'*','Access-Control-Allow-Methods':'POST,OPTIONS'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({organizations:[{id:state.organization,name:'HOMOLOGAÇÃO CONVITE HOSPEDADO',owner:true,role:'owner'}],invitations:[]})});
  }
  return route.abort();
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(web.url+'/convite');await page.getByLabel('Email da conta convidada').fill('cors-probe@example.test');
 const responsePromise=page.waitForResponse(r=>r.url().endsWith('/functions/v1/team-invite')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Enviar convite de homologação'}).click();const response=await responsePromise;
 assert.equal(response.status(),401);assert.deepEqual(await response.json(),{error:'AUTH_REQUIRED'});
 assert.equal(response.request().headers()['x-application-name'],'agrigest');
 assert.equal(response.headers()['access-control-allow-origin'],web.url);assert.deepEqual(errors,[]);
 report.passed=true;report.realSdkHeadersAccepted=true;report.invalidIdentityRejected=true;report.status=401;
 console.log('PASS: formulário publicado enviou pelo SDK com x-application-name; CORS passou e a identidade inválida foi recusada com AUTH_REQUIRED. Nenhum convite ou email criado.');
}finally{await browser?.close();await writeFile(join(state.folder,'cors-browser-result.json'),JSON.stringify(report,null,2));}
