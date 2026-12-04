// Public configuration only. The main deployment must include licensing, not the local pilot.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('..',import.meta.url));
const config=JSON.parse(await readFile(join(root,'licensed-windows/public-config.json'),'utf8'));
assert.match(config.project,/^[a-z]{20}$/);
assert.equal(config.url,'https://'+config.project+'.supabase.co');
assert.ok(!config.anonKey.startsWith('sb_secret_'));
if(!config.anonKey.startsWith('sb_publishable_'))assert.equal(JSON.parse(Buffer.from(config.anonKey.split('.')[1],'base64url')).role,'anon');
assert.equal(config.offlinePublicKey.jwk.kty,'EC');
assert.equal(config.offlinePublicKey.jwk.crv,'P-256');
assert.ok(!config.offlinePublicKey.jwk.d);
assert.equal(config.billingEnabled,true,'Production checkout must be explicitly configured.');
const env={...process.env};
for(const name of Object.keys(env))if(/^VITE_|SUPABASE_|ASAAS_|SECRET|API_KEY|TOKEN|PASSWORD/.test(name))delete env[name];
Object.assign(env,{
 VITE_OPERATIONAL_PILOT:'false',VITE_APPLICATION_REVIEW:'false',VITE_LICENSING_COMMERCIAL:'true',
 VITE_LICENSING_ENVIRONMENT:'production',VITE_LICENSING_PROJECT_REF:config.project,
 VITE_SUPABASE_URL:config.url,VITE_SUPABASE_ANON_KEY:config.anonKey,
 VITE_LICENSING_URL:config.url,VITE_LICENSING_PUBLIC_KEY:config.anonKey,
 VITE_LICENSING_OFFLINE_PUBLIC_KEY:JSON.stringify(config.offlinePublicKey),
 VITE_LICENSING_BILLING_ENABLED:'true',VITE_LICENSING_ACCOUNT_PORTAL:'https://agrigeest.netlify.app'
});
const result=spawnSync(process.execPath,[join(root,'node_modules/vite/bin/vite.js'),'build','--mode','production'],{cwd:root,env,stdio:'inherit',windowsHide:true,timeout:180000});
assert.equal(result.status,0,'Production PWA build failed.');
await writeFile(join(root,'dist/release.json'),JSON.stringify({application:'AgriGest',licensing:true,billing:true,project:config.project,accountPortal:env.VITE_LICENSING_ACCOUNT_PORTAL,commit:process.env.COMMIT_REF??null}));
