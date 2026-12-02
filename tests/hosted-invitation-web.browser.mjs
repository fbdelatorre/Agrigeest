import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve,sep,extname} from 'node:path';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-auth-web.local.json','utf8'));assert.ok(state.invitationTestOrganizationId);
const root=resolve(state.dist),origin='https://'+'a'.repeat(24)+'--agrigeest.netlify.app',invitation=randomUUID(),owner=randomUUID(),recipient=randomUUID(),other=randomUUID(),calls=[],errors=[];
let browser,accepted=false;const report={passed:false,realRequestsBlocked:true};
const user=id=>({id,email:id===owner?'owner@example.test':id===recipient?'recipient@example.test':'other@example.test',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString(),identities:[]});
const session=id=>{const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;return {access_token:part({alg:'HS256',typ:'JWT'})+'.'+part({sub:id,exp,session_id:randomUUID(),aud:'authenticated'})+'.c2lnbmF0dXJl',refresh_token:'mock-refresh',expires_in:3600,expires_at:exp,token_type:'bearer',user:user(id)};};
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 async function context(id){
  const context=await browser.newContext();await context.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:'sb-'+state.project+'-auth-token',value:session(id)});
  await context.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   if(url.origin===origin){const file=resolve(root,'.'+(extname(url.pathname)?url.pathname:'/index.html'));assert.ok(file.startsWith(root+sep));return route.fulfill({status:200,contentType:extname(file)==='.js'?'application/javascript':extname(file)==='.css'?'text/css':'text/html',body:await readFile(file)});}
   assert.equal(url.hostname,state.project+'.supabase.co');const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':request.headers()['access-control-request-headers']??'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const body=request.method()==='POST'?request.postDataJSON():null;calls.push({actor:id,path:url.pathname,body});let result;
   if(url.pathname==='/auth/v1/user')result=user(id);
   else if(url.pathname.endsWith('/workspace_home'))result={organizations:id===owner?[{id:state.invitationTestOrganizationId,name:'HOMOLOGAÇÃO CONVITE HOSPEDADO',owner:true,role:'owner'}]:id===recipient&&accepted?[{id:state.invitationTestOrganizationId,name:'HOMOLOGAÇÃO CONVITE HOSPEDADO',owner:false,role:'field_monitor'}]:[],invitations:id===recipient&&!accepted?[{id:invitation,organization:'HOMOLOGAÇÃO CONVITE HOSPEDADO',role:'field_monitor'}]:[]};
   else if(url.pathname.endsWith('/invitation_preview'))result={id:invitation,email:user(recipient).email,organization:'HOMOLOGAÇÃO CONVITE HOSPEDADO',role:'field_monitor'};
   else if(url.pathname.endsWith('/team-invite')){assert.equal(id,owner);assert.equal(body.organization_id,state.invitationTestOrganizationId);assert.equal(body.role,'field_monitor');assert.deepEqual(body.farms,[]);result={state:'sent',invitation_id:invitation,registered:true};}
   else if(url.pathname.endsWith('/workspace_accept')){assert.equal(id,recipient);assert.equal(body.p_invite,invitation);accepted=true;result=randomUUID();}
   else throw Error('Unexpected endpoint: '+url.pathname);
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(result)});
  });return context;
 }
 const ownerContext=await context(owner),op=await ownerContext.newPage();op.on('pageerror',e=>errors.push(e.message));await op.goto(origin+'/convite');await op.getByLabel('Email da conta convidada').fill(user(recipient).email);await op.getByRole('button',{name:'Enviar convite de homologação'}).click();await op.getByRole('status').filter({hasText:'Convite encaminhado.'}).waitFor();
 const link=origin+'/convite#'+new URLSearchParams({convite:invitation,token:'a'.repeat(64)});
 const wrongContext=await context(other),wp=await wrongContext.newPage();wp.on('pageerror',e=>errors.push(e.message));await wp.goto(link);await wp.getByRole('alert').filter({hasText:'Este convite é para outra conta.'}).waitFor();assert.equal(await wp.getByRole('button',{name:'Aceitar convite',exact:true}).count(),0);
 const recipientContext=await context(recipient),rp=await recipientContext.newPage();rp.on('pageerror',e=>errors.push(e.message));await rp.goto(link);await rp.getByRole('button',{name:'Aceitar convite',exact:true}).click();await rp.getByText('Convite de teste aceito.',{exact:false}).waitFor();await rp.getByRole('button',{name:'Conferir vínculo após aceitar'}).click();await rp.getByRole('status').filter({hasText:'Vínculo confirmado:'}).waitFor();
 assert.equal(await rp.getByRole('link',{name:'Abrir fazenda e conferir aparelhos'}).count(),0);assert.equal(calls.filter(c=>c.path.endsWith('/workspace_accept')).length,1);assert.deepEqual(errors,[]);
 report.passed=true;report.ownerInvite=true;report.wrongAccountBlocked=true;report.canonicalAcceptance=true;report.correctRoleDisplayed=true;console.log('PASS: envio e aceitação canônicos no preview; outra conta bloqueada e função confirmada, com API simulada e sem lançamentos agrícolas.');
}finally{await browser?.close();await writeFile(join(state.folder,'hosted-invitation-browser-result.json'),JSON.stringify(report,null,2));}
