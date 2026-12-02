// Authentication-only preview. No field operation UI, PWA cache or server secrets.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {loadEnv} from 'vite';
import assert from 'node:assert/strict';
assert.equal(process.argv[2],'--prepare-only');
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),backup=JSON.parse(await readFile(join(index.folder,'manifest.json'),'utf8'));
const project=backup.sourceProject;assert.match(project,/^[a-z]{20}$/);
const config=loadEnv('production',process.cwd(),'VITE_');assert.equal(config.VITE_SUPABASE_URL,`https://${project}.supabase.co`);
const publicKey=config.VITE_SUPABASE_ANON_KEY;assert.ok(publicKey&&!publicKey.startsWith('sb_secret_'));
if(!publicKey.startsWith('sb_publishable_')){const payload=JSON.parse(Buffer.from(publicKey.split('.')[1],'base64url').toString());assert.equal(payload.role,'anon');if(payload.ref)assert.equal(payload.ref,project);}
const folder=join(index.folder,'auth-web-'+randomBytes(6).toString('hex')),dist=join(folder,'dist');await mkdir(folder);
const env={...process.env};for(const name of Object.keys(env))if(/^VITE_|SUPABASE_|ASAAS_|SECRET|API_KEY|TOKEN|PASSWORD/.test(name))delete env[name];
Object.assign(env,{VITE_SUPABASE_URL:`https://${project}.supabase.co`,VITE_SUPABASE_ANON_KEY:publicKey,VITE_OPERATIONAL_PILOT:'false',VITE_LICENSING_COMMERCIAL:'false'});
let invitationTest;
try{invitationTest=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-invitation-test.local.json','utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
if(invitationTest){assert.ok(invitationTest.rehearsed&&invitationTest.project===project);assert.match(invitationTest.organization,/^[a-f0-9-]{36}$/i);env.VITE_INVITE_HOMOLOGATION_ORG_ID=invitationTest.organization;}
const result=spawnSync(process.execPath,['node_modules/vite/bin/vite.js','build','--config','auth-homologation/vite.config.ts','--mode','auth-homologation','--outDir',dist],{env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:16*1024*1024});
await writeFile(join(folder,'build.log'),result.stdout+result.stderr);assert.equal(result.status,0,'Build de autenticação não concluído.');
await writeFile(join(dist,'_redirects'),'/* /index.html 200\n');
await writeFile(join(dist,'_headers'),`/*
  Cache-Control: no-store
  X-Robots-Tag: noindex, nofollow
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src https://${project}.supabase.co; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
`);
const files=[];
async function scan(base=''){for(const entry of await readdir(join(dist,base),{withFileTypes:true})){const name=base?base+'/'+entry.name:entry.name;if(entry.isDirectory())await scan(name);else{assert.ok(name==='index.html'||['_headers','_redirects'].includes(name)||/^assets\/[A-Za-z0-9_.-]+\.(js|css|woff2?|svg|png)$/.test(name),'Arquivo não permitido no preview.');const value=await readFile(join(dist,name));assert.ok(!value.includes(Buffer.from('AGRIGEST_OFFLINE_SIGNING_PRIVATE_JWK')));files.push({name,sha1:createHash('sha1').update(value).digest('hex'),sha256:createHash('sha256').update(value).digest('hex')});}}}
await scan();assert.ok(files.some(f=>f.name==='index.html'));
const state={folder,dist,project,files,prepared:true,authOnly:true,noFarmWriteUi:true,noServiceWorker:true,publicCredentialsOnly:true,published:false,invitationTestOrganizationId:invitationTest?.organization};
await writeFile(join(folder,'manifest.json'),JSON.stringify(state,null,2));await writeFile('checks.local/licensing-local/latest-auth-web.local.json',JSON.stringify(state,null,2));
console.log('PASS: preview de autenticação compilado com Supabase real e apenas chave pública; sem formulários agrícolas nem service worker. Ainda não publicado.');
