import assert from 'node:assert/strict';import http from 'node:http';import {readFile,writeFile} from 'node:fs/promises';import {join,resolve,sep,extname} from 'node:path';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core'),config=JSON.parse(await readFile('checks.local/licensing-local/latest-client-build-review.local.json','utf8'));assert.ok(config.passed&&config.reviewOnly);
let browser;const report={passed:false,productionTouched:false,results:[]};
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--disable-background-networking']});
 for(const name of ['app','manager']){
  const root=resolve(config.folder,name),server=http.createServer(async(req,res)=>{try{const path=new URL(req.url,'http://local').pathname,file=resolve(root,'.'+(extname(path)?path:'/index.html'));if(!file.startsWith(root+sep))throw Error();res.setHeader('Content-Type',({'.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'})[extname(file)]??'text/html');res.end(await readFile(file));}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port,context=await browser.newContext(),errors=[],signups=[];
  try{
   await context.route('**/*',async route=>{const request=route.request();if(request.url().startsWith(origin+'/'))return route.continue();const url=new URL(request.url());if(url.hostname==='a'.repeat(20)+'.supabase.co'&&url.pathname==='/auth/v1/signup'){
    const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'POST,OPTIONS','access-control-allow-headers':request.headers()['access-control-request-headers']??'authorization,apikey,content-type,x-client-info,x-supabase-api-version'};if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    signups.push({url:request.url(),body:request.postDataJSON()});return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify({user:{id:'00000000-0000-4000-8000-000000000001',email:'fictitious@example.test',aud:'authenticated',role:'authenticated',identities:[]},session:null})});
   }return route.abort();});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+(name==='app'?'/login':''));
   if(name==='app'){
    await page.getByRole('link',{name:'Cadastro sem fazenda e convites recebidos'}).waitFor();assert.equal(await page.getByText('AgriGest — TESTE LOCAL',{exact:false}).count(),0);
    await page.goto(origin+'/convite?cadastro=1');await page.getByRole('heading',{name:'Cadastro de usuário'}).waitFor();await page.getByLabel('Nome',{exact:true}).fill('Usuário Fictício');await page.getByLabel('Email',{exact:true}).fill('fictitious@example.test');await page.getByLabel('Senha',{exact:true}).fill('Abcd1234');await page.getByRole('button',{name:'Criar minha conta'}).click();await page.getByText('Cadastro solicitado.',{exact:false}).waitFor();assert.equal(signups.length,1);assert.equal(new URL(signups[0].url).searchParams.get('redirect_to'),'https://agrigeest.netlify.app/convite');assert.equal(signups[0].body.password.length,8);assert.equal(await page.getByText('No teste local, a mensagem fica',{exact:false}).count(),0);
   }else{await page.getByRole('heading',{name:'Gestor de licenças',exact:true}).waitFor();await page.getByRole('heading',{name:'Acesso administrativo',exact:true}).waitFor();assert.equal(await page.getByText('Integração em preparação.',{exact:false}).count(),0);}
   assert.deepEqual(errors,[]);report.results.push({name,passed:true});
  }finally{await context.close();await new Promise(r=>server.close(r));}
 }
 report.passed=true;console.log('PASS: builds comerciais do PWA e gestor abriram no navegador; cadastro com 8 caracteres direcionado à página correta, sem uso da API real.');
}catch(e){report.failure=e.message;throw e;}finally{await browser?.close();await writeFile('checks.local/licensing-local/commercial-build-browser-result.json',JSON.stringify(report,null,2));}
