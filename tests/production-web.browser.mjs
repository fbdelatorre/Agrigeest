// Test the exact production output anonymously; intercept all remote traffic.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('../checks.local/node_modules/playwright-core');
const root=resolve('dist'),release=JSON.parse(await readFile(resolve(root,'release.json'),'utf8'));
assert.equal(release.licensing,true);assert.equal(release.billing,true);assert.equal(release.accountPortal,'https://agrigeest.netlify.app');
const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://local').pathname,file=resolve(root,'.'+(extname(path)?path:'/index.html'));assert.ok(file.startsWith(root+sep));res.setHeader('Content-Type',({'.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'})[extname(file)]??'text/html');res.end(await readFile(file));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let browser;const errors=[],requests=[],report={passed:false,productionTouched:false};
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 for(const width of [1366,390]){
  const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  await context.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();requests.push(r.request().url());return r.abort();});
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/login');await page.getByRole('link',{name:'Esqueci minha senha',exact:true}).waitFor();await page.getByRole('link',{name:'Cadastro sem fazenda e convites recebidos'}).waitFor();
  await page.getByRole('link',{name:'Esqueci minha senha',exact:true}).click();await page.getByLabel('Email da sua conta').waitFor();
  await page.goto(origin+'/pilot-plans');await page.getByRole('heading',{name:'Plano e licenças',exact:true}).waitFor();await page.getByRole('heading',{name:'Entre para ver suas licenças',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'checks.local/licensing-local/production-plans-'+width+'.png',fullPage:true});await context.close();
 }
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);report.passed=true;
 console.log('PASS: saída exata de produção abre login, recuperação e planos em desktop/celular; licenciamento habilitado; nenhuma chamada real.');
}finally{await browser?.close();await new Promise(r=>server.close(r));await writeFile('checks.local/licensing-local/production-web-browser.local.json',JSON.stringify(report));}
