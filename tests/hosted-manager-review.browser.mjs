import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve,sep,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-manager-review.local.json','utf8'));assert.ok(state.readOnlyManager&&state.prepared);
const root=resolve(state.dist),origin='https://'+'b'.repeat(24)+'--agrigeest.netlify.app',actor=randomUUID(),factor=randomUUID(),calls=[],errors=[];
const user={id:actor,email:'manager@example.test',aud:'authenticated',role:'authenticated',identities:[]};
const session=aal=>{const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;return {access_token:part({alg:'HS256',typ:'JWT'})+'.'+part({sub:actor,exp,aal,aud:'authenticated',session_id:randomUUID()})+'.c2lnbmF0dXJl',refresh_token:'mock-manager-refresh',expires_in:3600,expires_at:exp,token_type:'bearer',user};};
let browser;const report={passed:false,realRequestsBlocked:true};
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 async function context(authorized){
  const context=await browser.newContext();let verified=false,active=false,events=[];
  const fixtureId=state.freeTestLicense??randomUUID(),otherId=randomUUID();
  await context.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:'agrigest-license-manager:'+state.project+'.supabase.co',value:session('aal1')});
  await context.route('**/*',async route=>{const request=route.request(),url=new URL(request.url());
   if(url.origin===origin){const file=resolve(root,'.'+(extname(url.pathname)?url.pathname:'/index.html'));assert.ok(file.startsWith(root+sep));return route.fulfill({status:200,contentType:extname(file)==='.js'?'application/javascript':extname(file)==='.css'?'text/css':'text/html',body:await readFile(file)});}
   assert.equal(url.hostname,state.project+'.supabase.co');
   const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':request.headers()['access-control-request-headers']??'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   calls.push({authorized,path:url.pathname,method:request.method()});let body=[];
   if(url.pathname==='/auth/v1/user')body={...user,factors:[]};
   else if(url.pathname==='/auth/v1/factors'){assert.ok(authorized);body={id:factor,type:'totp',totp:{qr_code:'<svg xmlns="http://www.w3.org/2000/svg"></svg>',secret:'FICTITIOUS_ONLY',uri:'otpauth://totp/fictitious?secret=FICTITIOUS_ONLY'}};}
   else if(url.pathname.endsWith('/challenge'))body={id:randomUUID(),type:'totp',expires_at:Math.floor(Date.now()/1000)+60};
   else if(url.pathname.endsWith('/verify')){verified=true;body=session('aal2');}
   else if(url.pathname.endsWith('/manager_access'))body={authorized,can_manage:authorized&&verified};
   else if(url.pathname==='/rest/v1/licenses')body=[{id:fixtureId,label:'Licença de fixture',status:active?'active':'pending',kind:'farm',period:'monthly',extras:0,amount_minor:0,complimentary:active,valid_until:active?new Date(Date.now()+86400000).toISOString():null,test_mode:false},{id:otherId,label:'Fazenda em consulta',status:'pending',kind:'farm',period:'monthly',extras:0,amount_minor:0,complimentary:false,valid_until:null,test_mode:false}];
   else if(url.pathname==='/rest/v1/events'){assert.ok(authorized&&verified);body=events;}
   else if(url.pathname==='/rest/v1/rpc/admin_set_license'){
    assert.ok(state.freeTestLicense&&authorized&&verified);const args=request.postDataJSON();assert.equal(args.p_id,fixtureId);assert.ok(['grant_free','revoke_free'].includes(args.p_action));assert.ok(args.p_reason.length>=3);assert.match(args.p_request,/^[a-f0-9-]{36}$/i);
    active=args.p_action==='grant_free';events.push({id:randomUUID(),license_id:fixtureId,action:args.p_action,created_at:new Date().toISOString(),details:{reason:args.p_reason}});body=null;
   }
   else{assert.ok(authorized&&verified,'Dados acessados antes de MFA');assert.ok(['/rest/v1/payments','/rest/v1/events','/rest/v1/provider_payments','/rest/v1/provider_audit','/rest/v1/extra_prices','/rest/v1/plan_prices','/rest/v1/rpc/admin_accounts','/rest/v1/rpc/admin_checkout_requests','/rest/v1/rpc/admin_billing_queue','/rest/v1/rpc/admin_subscription_changes'].includes(url.pathname),'Mutation/unexpected endpoint '+url.pathname);}
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});
  });return context;
 }
 const deniedContext=await context(false),denied=await deniedContext.newPage();denied.on('pageerror',e=>errors.push(e.message));await denied.goto(origin);await denied.getByRole('heading',{name:'Acesso não autorizado'}).waitFor();assert.equal(calls.filter(c=>!c.authorized&&c.path.includes('/rest/')&&!c.path.endsWith('/manager_access')).length,0);
 const managerContext=await context(true),page=await managerContext.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/?area=cliente');await page.getByRole('heading',{name:'Verificação em duas etapas'}).waitFor();await page.getByRole('button',{name:'Configurar ou usar autenticador'}).click();await page.getByLabel('Código do autenticador').fill('123456');await page.getByRole('button',{name:'Confirmar código'}).click();await page.getByRole('heading',{name:'Homologação do gestor — consulta'}).waitFor();await page.getByText('Licença de fixture',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Conceder cortesia',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Criar licença pendente'}).count(),0);assert.equal(await page.getByRole('button',{name:'Testar portal do cliente',includeHidden:false}).count(),0);
 if(state.freeTestLicense){
  page.on('dialog',dialog=>dialog.accept());assert.equal(await page.getByRole('button',{name:'Conceder cortesia de teste',exact:true}).count(),1);
  const other=page.locator('article').filter({has:page.getByText('Fazenda em consulta',{exact:true})});assert.equal(await other.getByRole('button').count(),0);
  await page.getByRole('button',{name:'Conceder cortesia de teste',exact:true}).click();await page.getByRole('button',{name:'Retirar cortesia de teste',exact:true}).waitFor();await page.getByText('Cortesia concedida',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Retirar cortesia de teste',exact:true}).click();await page.getByText('Cortesia retirada',{exact:true}).waitFor();
  assert.equal(calls.filter(call=>call.path.endsWith('/admin_set_license')).length,2);report.onlyFictitiousLicenseControls=true;report.grantRevokeAndHistoryPassed=true;
 }
 for(const width of [1366,390]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
 assert.deepEqual(errors,[]);report.passed=true;report.otherAccountRejected=true;report.mfaBeforeData=true;report.readOnlyControls=true;report.desktopAndMobile=true;
 console.log(state.freeTestLicense?'PASS: cortesia e retirada disponíveis somente na licença fictícia, com histórico e MFA; outra fazenda permanece em consulta. API simulada, sem efeitos reais.':'PASS: gestor de consulta exige autorização e MFA antes de carregar dados; não oferece criação, cortesia ou portal de contratação. API simulada, sem efeitos reais.');
}finally{await browser?.close();await writeFile(join(state.folder,'browser-result.json'),JSON.stringify(report,null,2));}
