import test from 'node:test';import assert from 'node:assert/strict';import {licensingClientConfiguration,profileCacheKey,validateClientBuildEnvironment} from '../src/features/licensing/clientConfiguration.ts';import {installationKey,offlineGrantKey} from '../src/features/licensing/offlineGrant.ts';import {pilotInstitutionKey,savePilotInstitution} from '../src/features/licensing/pilotSelection.ts';import {approvedCheckoutUrl} from '../src/features/licensing/checkoutUrl.ts';import {installationBody,operationalWithoutTestSeed} from '../scripts/publication-package-tools.mjs';
const project='a'.repeat(20),api=`https://${project}.supabase.co`,commercial={VITE_LICENSING_COMMERCIAL:'true',VITE_LICENSING_PROJECT_REF:project,VITE_SUPABASE_URL:api,VITE_LICENSING_ENVIRONMENT:'production'};
test('build refuses privileged credentials and signing secrets before bundling assets',()=>{
 assert.throws(()=>validateClientBuildEnvironment({VITE_SUPABASE_ANON_KEY:'sb_secret_fictitious'}));assert.throws(()=>validateClientBuildEnvironment({VITE_SERVER_SECRET:'fictitious'}));assert.throws(()=>validateClientBuildEnvironment({VITE_PILOT_OFFLINE_PUBLIC_KEY:JSON.stringify({privateJwk:{d:'fictitious'}})}));
 const jwt='eyJtest.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.fake';assert.throws(()=>validateClientBuildEnvironment({VITE_SUPABASE_ANON_KEY:jwt}));validateClientBuildEnvironment({...commercial,VITE_SUPABASE_ANON_KEY:'sb_publishable_fictitious'});
});
test('commercial runtime requires a fixed project and explicit environment without enabling legacy clients',()=>{
 const portal='https://'+'b'.repeat(24)+'--agrigeest.netlify.app';assert.equal(licensingClientConfiguration({...commercial,VITE_LICENSING_ACCOUNT_PORTAL:portal}).inviteRedirect,portal+'/convite');assert.throws(()=>licensingClientConfiguration({...commercial,VITE_LICENSING_ACCOUNT_PORTAL:'https://attacker.test'}),/Portal de conta inválido/);
 assert.equal(licensingClientConfiguration({}).enabled,false);assert.equal(licensingClientConfiguration({VITE_OPERATIONAL_PILOT:'true'}).api,'http://127.0.0.1:48721');const c=licensingClientConfiguration(commercial);assert.equal(c.audience,'agrigest-offline-v1:'+project);assert.equal(c.billingEnabled,false);
 for(const patch of [{VITE_OPERATIONAL_PILOT:'true'},{VITE_SUPABASE_URL:'https://foreign.test'},{VITE_LICENSING_ENVIRONMENT:''},{VITE_LICENSING_OFFLINE_PUBLIC_KEY:JSON.stringify({kid:'a'.repeat(64),jwk:{kty:'EC',crv:'P-256',x:'x',y:'y',d:'private'}})}])assert.throws(()=>licensingClientConfiguration({...commercial,...patch}));
});
test('storage scopes preserve legacy identifiers and isolate project, account and farm selections',()=>{
 const user='00000000-0000-4000-8000-000000000001',farm='00000000-0000-4000-8000-000000000002',store=new Map([['pending-original','unsubmitted'],[pilotInstitutionKey(user),'old-farm']]);
 savePilotInstitution(user,farm,{setItem:(k,v)=>store.set(k,v)},api);assert.equal(store.get('pending-original'),'unsubmitted');assert.equal(store.get(pilotInstitutionKey(user)),'old-farm');assert.equal(store.get(pilotInstitutionKey(user,api)),farm);
 assert.equal(installationKey(user,'l'),'agrigest-license-installation:http://127.0.0.1:48721:'+user+':l');assert.equal(installationKey(user,'l',api),'agrigest-license-installation:'+api+':'+user+':l');assert.notEqual(offlineGrantKey(user,farm),offlineGrantKey(user,farm,api));assert.equal(profileCacheKey(user),'agrigest:v2:profile:'+user);
});
test('payment navigation stays restricted to the selected Asaas environment',()=>{
 const prod='https://asaas.com/checkoutSession/show?id=abc_123',sandbox='https://sandbox.asaas.com/checkoutSession/show?id=abc_123';assert.equal(approvedCheckoutUrl(prod),null);assert.equal(approvedCheckoutUrl(prod,'production'),prod);assert.equal(approvedCheckoutUrl(sandbox,'production'),null);assert.equal(approvedCheckoutUrl(prod+'&other=x','production'),null);
});
test('package assembly removes only known installation guards and excludes the complete pilot seed',()=>{
 const guard="DO $$ BEGIN IF current_database()!~'^agrigest_licensing_pilot_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'LOCAL_PILOT_REQUIRED';END IF;END $$;";
 const result=installationBody('BEGIN;'+guard+"\nCREATE FUNCTION f() RETURNS void LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'LOCAL_PILOT_REQUIRED';END $$;\nCOMMIT;",{localGuard:true});assert.ok(result.includes("RAISE EXCEPTION 'LOCAL_PILOT_REQUIRED'"));assert.ok(!result.includes('current_database'));
 assert.throws(()=>installationBody('BEGIN;SELECT 1;COMMIT;',{localGuard:true}),/EXPECTED_INSTALLATION_GUARD/);assert.equal(operationalWithoutTestSeed('before DO $seed$ test fake records END $seed$;after'),'before after');assert.throws(()=>operationalWithoutTestSeed('missing'),/EXPECTED_TEST_SEED/);
});
