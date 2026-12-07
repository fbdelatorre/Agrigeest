import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('../checks.local/node_modules/playwright-core');
const base=await readFile('dist/index.html','utf8'),worker=await readFile('dist/service-worker.js','utf8');
const main=base.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];assert.ok(main);
assert.ok(/"?revision"?\s*:\s*["'][a-f0-9]+["']/.test(worker),'Precache manifest must include index revision');
let version='A';
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  res.setHeader('Cache-Control','no-cache, no-store');
  if(path==='/service-worker.js'){
   const revision=createHash('md5').update(version).digest('hex');
   res.setHeader('Content-Type','application/javascript');
   return res.end(worker.replaceAll(main.slice(1),'assets/update-fixture-'+version+'.js').replace(/"?revision"?\s*:\s*["'][a-f0-9]+["']/g,'revision:"'+revision+'"')+'\n// build '+version);
  }
  if(/^\/assets\/update-fixture-[ABC]\.js$/.test(path)){
   const chosen=path.match(/fixture-([ABC])/)[1];res.setHeader('Content-Type','application/javascript');
   return res.end((await readFile(join('dist',main),'utf8'))+'\ndocument.documentElement.dataset.testBuild="'+chosen+'";');
  }
  if(!path.includes('.')||path==='/index.html'){
   res.setHeader('Content-Type','text/html');
   return res.end(base.replace(main,'/assets/update-fixture-'+version+'.js').replace('</head>','<meta name="test-build" content="'+version+'"></head>'));
  }
  res.setHeader('Content-Type',path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':path.endsWith('.json')?'application/json':'application/octet-stream');
  res.end(await readFile(join('dist',path)));
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 const context=await browser.newContext();await context.route(/https:\/\/.*/,route=>route.abort());
 const page=await context.newPage();page.setDefaultTimeout(20000);
 await page.goto(origin+'/login');await page.waitForFunction(()=>document.documentElement.dataset.testBuild==='A');
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 await page.evaluate(async()=>{
  localStorage.setItem('update-preserved-draft','do not erase');
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('agrigest-field-data',1);r.onupgradeneeded=()=>r.result.createObjectStore('field-records',{keyPath:['scope','id']}).createIndex('scope','scope');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  await new Promise((resolve,reject)=>{const tx=db.transaction('field-records','readwrite');tx.objectStore('field-records').put({scope:'fixture:only',id:'unsent-record',state:'blocked',record:{report:'Preserve'}});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});db.close();
 });
 version='B';await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.testBuild==='B');
 for(const path of ['/','/login','/recuperar-senha','/index.html']){
  await page.goto(origin+path);await page.waitForFunction(()=>document.documentElement.dataset.testBuild==='B');
  assert.equal(await page.locator('meta[name="test-build"]').getAttribute('content'),'B');
 }
 await page.goto(origin+'/recuperar-senha');await page.getByLabel('Email da sua conta',{exact:true}).fill('draft@example.test');
 const other=await context.newPage();await other.goto(origin+'/recuperar-senha');await other.getByLabel('Email da sua conta',{exact:true}).fill('other-draft@example.test');
 // Ensure B is installed before introducing C, then verify no automatic reload.
 await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update();});
 version='C';await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update();});
 await page.getByRole('button',{name:'Atualizar todo o aplicativo',exact:true}).waitFor();
 assert.equal(await page.getByLabel('Email da sua conta',{exact:true}).inputValue(),'draft@example.test');
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.testBuild),'B');
 await other.getByRole('button',{name:'Depois',exact:true}).click();assert.equal(await other.getByLabel('Email da sua conta',{exact:true}).inputValue(),'other-draft@example.test');assert.equal(await other.getByRole('button',{name:'Atualizar todo o aplicativo',exact:true}).count(),0);await other.close();
 await page.getByRole('button',{name:'Atualizar todo o aplicativo',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.testBuild==='C');
 await context.setOffline(true);await page.goto(origin+'/login');await page.waitForFunction(()=>document.documentElement.dataset.testBuild==='C');
 const preserved=await page.evaluate(async()=>{
  const db=await new Promise(resolve=>{const r=indexedDB.open('agrigest-field-data',1);r.onsuccess=()=>resolve(r.result);});
  const entry=await new Promise(resolve=>{const r=db.transaction('field-records').objectStore('field-records').get(['fixture:only','unsent-record']);r.onsuccess=()=>resolve(r.result);});db.close();return{marker:localStorage.getItem('update-preserved-draft'),entry};
 });
 assert.equal(preserved.marker,'do not erase');assert.equal(preserved.entry.record.report,'Preserve');assert.equal(preserved.entry.state,'blocked');
 await writeFile('checks.local/invitation-help-2026-12-07/pwa-update-result.json',JSON.stringify({passed:true,versions:['A','B','C'],routes:['/','/login','/recuperar-senha','/index.html'],offlinePassed:true,pendingPreserved:true,dirtyFormNotReloaded:true,productionTouched:false},null,2));
 console.log('PASS: F5 updates all routes; explicit full update, offline startup, unsent records and open-form protection verified across three releases.');
}finally{await browser?.close();server.close();}
