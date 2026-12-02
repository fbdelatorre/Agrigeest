import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('../checks.local/node_modules/playwright-core');
const state=JSON.parse(await readFile('checks.local/licensing-local/latest-auth-web.local.json','utf8'));
assert.ok(state.published&&state.authRedirectsConfigured&&state.productionUnchanged);
const origin=new URL(state.url);assert.equal(origin.protocol,'https:');assert.ok(origin.hostname.endsWith('--agrigeest.netlify.app'));
let browser;const report={passed:false,formSubmitted:false,accountModified:false};
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 const context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of [1366,390]){
  await page.setViewportSize({width,height:900});
  const response=await page.goto(state.url+'/login');assert.equal(response.status(),200);
  await page.getByRole('heading',{name:'Entrar na conta',exact:true}).waitFor();await page.getByText('HOMOLOGAÇÃO DE ACESSO • CONTA REAL',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.getByRole('link',{name:'Criar conta sem fazenda'}).click();await page.getByRole('heading',{name:'Cadastro de usuário'}).waitFor();
  await page.getByRole('link',{name:'Esqueci minha senha'}).click();await page.getByRole('heading',{name:'Recuperar senha'}).waitFor();
  assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
 }
 assert.deepEqual(errors,[]);report.passed=true;report.desktopAndMobile=true;report.noServiceWorker=true;
 console.log('PASS: preview publicado abriu login, cadastro e recuperação em desktop/celular; sem envio de formulário, alteração de conta ou service worker.');
}finally{await browser?.close();await writeFile(join(state.folder,'published-browser-result.json'),JSON.stringify(report,null,2));}
