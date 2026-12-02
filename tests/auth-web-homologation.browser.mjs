import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join,sep,extname} from 'node:path';
import http from 'node:http';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-auth-web.local.json','utf8'));assert.ok(state.prepared&&state.authOnly);
const root=resolve(state.dist),report={passed:false,realRequestsBlocked:true};let browser;
const server=http.createServer(async(req,res)=>{try{const path=new URL(req.url,'http://local').pathname,file=resolve(root,'.'+(extname(path)?path:'/index.html'));assert.ok(file.startsWith(root+sep));res.setHeader('Content-Type',extname(file)==='.js'?'application/javascript':extname(file)==='.css'?'text/css':'text/html');res.end(await readFile(file));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 const context=await browser.newContext(),calls=[],errors=[];let rateLimited=false;
 const user={id:'00000000-0000-4000-8000-000000000001',email:'fictitious@example.test',aud:'authenticated',role:'authenticated',identities:[]};
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());if(request.url().startsWith(origin+'/'))return route.continue();
  if(url.hostname!==state.project+'.supabase.co')return route.abort();
  const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,HEAD,POST,PUT,OPTIONS','Access-Control-Allow-Headers':request.headers()['access-control-request-headers']??'*','Access-Control-Expose-Headers':'Content-Range'};
  if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
  calls.push({path:url.pathname,url:request.url(),method:request.method(),body:request.method()==='POST'||request.method()==='PUT'?request.postDataJSON():null});
  if(url.pathname==='/auth/v1/recover'&&rateLimited)return route.fulfill({status:429,headers,contentType:'application/json',body:JSON.stringify({code:'over_email_send_rate_limit',msg:'For security purposes, you can only request this after 35 seconds.'})});
  let body={};
  if(url.pathname==='/auth/v1/signup')body={user,session:null};
  else if(url.pathname==='/auth/v1/user')body=user;
  else if(url.pathname==='/rest/v1/user_profiles')body={id:user.id,institution_id:'00000000-0000-4000-8000-000000000002'};
  else if(url.pathname.startsWith('/rest/v1/')){assert.equal(request.method(),'HEAD');headers['Content-Range']='0-0/31';}
  else assert.equal(url.pathname,'/auth/v1/recover');
  return route.fulfill({status:200,headers,contentType:'application/json',body:request.method()==='HEAD'?'':JSON.stringify(body)});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);await page.getByRole('heading',{name:'Entrar na conta'}).waitFor();await page.getByText('HOMOLOGAÇÃO DE ACESSO • CONTA REAL',{exact:true}).waitFor();
 await page.getByRole('link',{name:'Criar conta sem fazenda'}).click();await page.getByLabel('Nome',{exact:true}).fill('Usuário Fictício');await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Senha',{exact:true}).fill('Abcd1234');await page.getByRole('button',{name:'Criar conta',exact:true}).click();await page.getByRole('status').filter({hasText:'Cadastro solicitado.'}).waitFor();
 const signup=calls.find(c=>c.path==='/auth/v1/signup');assert.equal(new URL(signup.url).searchParams.get('redirect_to'),origin+'/login');assert.equal(signup.body.data.institution_id,undefined);assert.equal(signup.body.data.role,undefined);
 await page.getByRole('link',{name:'Esqueci minha senha'}).click();await page.getByLabel('Email da sua conta').fill(user.email);await page.getByRole('button',{name:'Enviar link de recuperação'}).click();await page.getByRole('status').filter({hasText:'Se este email tiver uma conta'}).waitFor();
 assert.equal(new URL(calls.find(c=>c.path==='/auth/v1/recover').url).searchParams.get('redirect_to'),origin+'/recuperar-senha');
 await page.getByRole('button',{name:/Aguarde \d+s/}).waitFor();assert.equal(await page.getByRole('button',{name:/Aguarde \d+s/}).isDisabled(),true);
 await page.reload();await page.getByRole('button',{name:/Aguarde \d+s/}).waitFor();assert.equal(calls.filter(c=>c.path==='/auth/v1/recover').length,1,'Reload keeps the resend cooldown without another request');
 const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),jwt=part({alg:'HS256',typ:'JWT'})+'.'+part({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,aud:'authenticated'})+'.c2lnbmF0dXJl';
 await page.goto('about:blank');await page.goto(origin+'/recuperar-senha#'+new URLSearchParams({access_token:jwt,refresh_token:'mock-refresh',expires_in:'3600',token_type:'bearer',type:'recovery'}));
 await page.getByLabel('Nova senha',{exact:true}).fill('Abcd1234');await page.getByLabel('Confirmar nova senha').fill('Abcd1234');await page.getByRole('button',{name:'Salvar nova senha'}).click();await page.getByText('Senha atualizada com sucesso.',{exact:true}).waitFor();await page.getByRole('button',{name:'Continuar',exact:true}).click();
 await page.getByRole('heading',{name:'Conta conectada'}).waitFor();await page.getByRole('button',{name:'Verificar leitura da fazenda'}).click();await page.getByRole('status').filter({hasText:'Leitura autorizada: 31 áreas e 31 produtos.'}).waitFor();
 assert.ok(calls.filter(c=>c.path.startsWith('/rest/')).every(c=>['GET','HEAD'].includes(c.method)));assert.equal(calls.some(c=>c.path.includes('/functions/')),false);
 assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);assert.deepEqual(errors,[]);
 rateLimited=true;const limited=await context.newPage();limited.on('pageerror',e=>errors.push(e.message));await limited.goto(origin+'/recuperar-senha');await limited.getByLabel('Email da sua conta').fill(user.email);await limited.getByRole('button',{name:'Enviar link de recuperação'}).click();await limited.getByRole('alert').filter({hasText:'Aguarde 35 segundos'}).waitFor();assert.equal(await limited.getByRole('button',{name:/Aguarde \d+s/}).isDisabled(),true);assert.deepEqual(errors,[]);
 report.passed=true;report.registrationWithoutFarm=true;report.recoveryAndPasswordUpdate=true;report.readOnlyFarmCheck=true;report.noServiceWorker=true;
 console.log('PASS: preview web validado com API simulada; cadastro sem fazenda, recuperação, nova senha e apenas leitura agrícola. Nenhum email ou registro real alterado.');
}finally{await browser?.close();await new Promise(r=>server.close(r));await writeFile(join(state.folder,'browser-result.json'),JSON.stringify(report,null,2));}
