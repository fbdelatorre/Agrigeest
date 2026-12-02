import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {loadEnv} from 'vite';
import assert from 'node:assert/strict';
assert.ok(['--prepare-only','--prepare-free-test','--prepare-owner-review'].includes(process.argv[2]));
const freeTest=process.argv[2]==='--prepare-free-test';
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),backup=JSON.parse(await readFile(join(index.folder,'manifest.json'),'utf8')),project=backup.sourceProject;
assert.match(project,/^[a-z]{20}$/);const config=loadEnv('production',process.cwd(),'VITE_');assert.equal(config.VITE_SUPABASE_URL,`https://${project}.supabase.co`);
const publicKey=config.VITE_SUPABASE_ANON_KEY;assert.ok(publicKey&&!publicKey.startsWith('sb_secret_'));if(!publicKey.startsWith('sb_publishable_'))assert.equal(JSON.parse(Buffer.from(publicKey.split('.')[1],'base64url')).role,'anon');
const folder=join(index.folder,'manager-review-'+randomBytes(6).toString('hex')),dist=join(folder,'dist');await mkdir(folder);
const env={...process.env};for(const key of Object.keys(env))if(/^VITE_|SUPABASE_|ASAAS_|SECRET|API_KEY|TOKEN|PASSWORD/.test(key))delete env[key];
Object.assign(env,{VITE_LICENSING_COMMERCIAL:'true',VITE_LICENSING_ENVIRONMENT:'production',VITE_LICENSING_PROJECT_REF:project,VITE_LICENSING_URL:`https://${project}.supabase.co`,VITE_LICENSING_PUBLIC_KEY:publicKey,VITE_LICENSING_BILLING_ENABLED:'false',VITE_LICENSING_MANAGER_READ_ONLY:'true'});
let freeTestLicense,ownerReviewLicense;
if(process.argv[2]==='--prepare-owner-review'){const owner=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-owner-review.local.json','utf8'));assert.ok(owner.prepared&&owner.ownerConfirmed&&owner.publicDataPreserved&&owner.readOnly);assert.equal(owner.project,project);ownerReviewLicense=owner.license;env.VITE_LICENSING_OWNER_REVIEW_LICENSE=owner.license;env.VITE_LICENSING_OWNER_REVIEW_ORG=owner.organization;}
if(freeTest){const test=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-free-test.local.json','utf8'));assert.ok(test.rehearsed&&test.publicDataPreserved&&test.controlsDisabled);assert.equal(test.project,project);freeTestLicense=test.license;assert.match(freeTestLicense,/^[a-f0-9-]{36}$/i);env.VITE_LICENSING_FREE_TEST_LICENSE=freeTestLicense;}
const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','licensing-manager/vite.config.ts','--mode','hosted-manager-review','--outDir',dist],{env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:16*1024*1024});await writeFile(join(folder,'build.log'),result.stdout+result.stderr);assert.equal(result.status,0,'Build do gestor incompleto.');
await writeFile(join(dist,'_redirects'),'/* /index.html 200\n');
await writeFile(join(dist,'_headers'),`/*
  Cache-Control: no-store
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src https://${project}.supabase.co; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
`);
const files=[];async function scan(base=''){for(const entry of await readdir(join(dist,base),{withFileTypes:true})){const name=base?base+'/'+entry.name:entry.name;if(entry.isDirectory())await scan(name);else{assert.ok(['index.html','_headers','_redirects'].includes(name)||/^assets\/[A-Za-z0-9_.-]+\.(js|css|svg|png|woff2?)$/.test(name));const bytes=await readFile(join(dist,name));files.push({name,sha1:createHash('sha1').update(bytes).digest('hex'),sha256:createHash('sha256').update(bytes).digest('hex')});}}}await scan();
const state={folder,dist,project,files,prepared:true,readOnlyManager:true,freeTestLicense,ownerReviewLicense,publicCredentialsOnly:true,published:false};await writeFile(join(folder,'manifest.json'),JSON.stringify(state,null,2));await writeFile('checks.local/licensing-local/latest-hosted-manager-review.local.json',JSON.stringify(state,null,2));
console.log(ownerReviewLicense?'PASS: consulta do proprietário compilada com chave pública e sem controles de alteração. Ainda não publicada.':'PASS: gestor comercial compilado em modo de consulta, com chave pública e MFA obrigatório no servidor. Ainda não publicado.');
