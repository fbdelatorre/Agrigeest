import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
assert.equal(process.argv[2],'--prepare-only');
const config=JSON.parse(await readFile('licensed-windows/public-config.json','utf8')),activation=JSON.parse(await readFile('checks.local/licensing-local/latest-controlled-activation.local.json','utf8')),manager=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-platform-manager.local.json','utf8'));
assert.ok(activation.activated&&activation.verified&&manager.authorized);assert.equal(config.project,activation.project);assert.equal(config.project,manager.project);
const folder=resolve('checks.local/licensing-local','manager-operations-'+randomBytes(6).toString('hex')),dist=join(folder,'dist');await mkdir(folder);
const env={...process.env};for(const key of Object.keys(env))if(/^VITE_|SUPABASE_|ASAAS_|SECRET|API_KEY|TOKEN|PASSWORD/.test(key))delete env[key];
Object.assign(env,{VITE_LICENSING_COMMERCIAL:'true',VITE_LICENSING_ENVIRONMENT:'production',VITE_LICENSING_PROJECT_REF:config.project,VITE_LICENSING_URL:config.url,VITE_LICENSING_PUBLIC_KEY:config.anonKey,VITE_LICENSING_BILLING_ENABLED:'false',VITE_LICENSING_MANAGER_READ_ONLY:'false',VITE_LICENSING_MANAGER_OPERATIONS_ONLY:'true'});
const build=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','licensing-manager/vite.config.ts','--mode','manager-operations','--outDir',dist],{env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:16*1024*1024});await writeFile(join(folder,'build.log'),build.stdout+build.stderr);assert.equal(build.status,0);
await writeFile(join(dist,'_redirects'),'/* /index.html 200\n');await writeFile(join(dist,'_headers'),`/*
  Cache-Control: no-store
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${config.url}; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
`);
const files=[];async function scan(base=''){for(const entry of await readdir(join(dist,base),{withFileTypes:true})){const name=base?base+'/'+entry.name:entry.name;if(entry.isDirectory())await scan(name);else{assert.ok(['index.html','_headers','_redirects'].includes(name)||/^assets\/[A-Za-z0-9_.-]+\.(js|css|svg|png|woff2?)$/.test(name));const body=await readFile(join(dist,name));assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY-----|sb_secret_[A-Za-z0-9_-]{20,}|aact_prod_[A-Za-z0-9_-]{20,}/.test(body.toString()));files.push({name,sha1:createHash('sha1').update(body).digest('hex'),sha256:createHash('sha256').update(body).digest('hex')});}}}await scan();
const state={folder,dist,project:config.project,prepared:true,operationsManager:true,billingEnabled:false,publicCredentialsOnly:true,files,published:false};await writeFile('checks.local/licensing-local/latest-manager-operations.local.json',JSON.stringify(state,null,2));console.log('PASS: gestor de cortesias e preços preparado; nenhuma alteração remota.');
