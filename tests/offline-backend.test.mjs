import test from 'node:test';import assert from 'node:assert/strict';import {generateKeyPairSync,createHash} from 'node:crypto';
import {createOfflineSigner,createOfflineAuthorizationHandler} from '../licensing-server-local/supabase/functions/_shared/offlineAuthorization.mjs';
import {createHostedOfflineHandler} from '../licensing-server-local/supabase/functions/_shared/offlineRuntime.mjs';
import {verifyOfflineGrant} from '../src/features/licensing/offlineGrant.ts';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),project='a'.repeat(20),audience='agrigest-offline-v1:'+project,secret='a'.repeat(64),issued=Math.floor(Date.now()/1000),origin='https://agrigeest.netlify.app';
const privateJwk=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'}),signer=await createOfflineSigner(privateJwk);
const args={p_license:id(1),p_installation:id(2),p_secret:secret},actor={id:id(3),sessionId:id(4)};
const payload=()=>({version:1,aud:audience,sub:actor.id,session_id:actor.sessionId,institution_id:id(5),installation:args.p_installation,source_license:args.p_license,license_id:id(6),proof_hash:createHash('sha256').update(secret).digest('hex'),name:'Fazenda fictícia',role:'field_monitor',issued_at:issued,expires_at:issued+3600,permissions:Object.fromEntries(['areas','maps','inventory','operations','maintenance','monitoring','recommendations','rainfall','precision'].map(m=>[m,{read:['areas','monitoring','rainfall'].includes(m),write:['monitoring','rainfall'].includes(m)}]))});
const request=(body=args,headers={})=>new Request('https://example.test/functions/v1/offline-authorization',{method:'POST',headers:{origin,authorization:'Bearer fictitious','x-agrigest-institution-id':id(5),...headers},body:JSON.stringify(body)});
const handler=options=>createOfflineAuthorizationHandler({audience,signer,allowedOrigins:[origin],authenticate:async()=>actor,authorize:async()=>payload(),...options});

test('offline preview is pinned to one exact deployment and allows SDK preflight headers',async()=>{
 const portal='https://'+'c'.repeat(24)+'--agrigeest.netlify.app',config={SUPABASE_URL:`https://${project}.supabase.co`,SUPABASE_ANON_KEY:'public-test-key',AGRIGEST_PROJECT_REF:project,AGRIGEST_OFFLINE_ENABLED:'true',AGRIGEST_OFFLINE_AUDIENCE:audience,AGRIGEST_OFFLINE_SIGNING_PRIVATE_JWK:JSON.stringify(privateJwk),AGRIGEST_OFFLINE_SIGNING_KID:signer.publicConfig.kid,AGRIGEST_OFFLINE_PORTAL:portal};
 const runtime=await createHostedOfflineHandler(k=>config[k],()=>{throw Error('No backend call for preflight');});
 const response=await runtime(new Request('https://edge.test',{method:'OPTIONS',headers:{origin:portal,'Access-Control-Request-Headers':'x-application-name,x-supabase-api-version,authorization'}}));assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),portal);assert.ok(response.headers.get('Access-Control-Allow-Headers').includes('x-application-name'));
 assert.equal((await runtime(new Request('https://edge.test',{method:'OPTIONS',headers:{origin:'https://'+'b'.repeat(24)+'--agrigeest.netlify.app'}}))).status,403);
 const bad=await createHostedOfflineHandler(k=>({...config,AGRIGEST_OFFLINE_PORTAL:'https://foreign.test'})[k]);assert.equal((await bad(request())).status,503);
});

test('hosted-compatible signature verifies only with pinned public key and explicit project audience',async()=>{
 const response=await handler()(request());assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const token=await response.json(),expected={user:actor.id,sessionId:actor.sessionId,institution:id(5),installation:args.p_installation,secret,audience};
 assert.equal((await verifyOfflineGrant(token,signer.publicConfig,expected)).active,true);
 await assert.rejects(verifyOfflineGrant(token,signer.publicConfig,{...expected,audience:undefined}),/SCOPE_MISMATCH/);
 await assert.rejects(verifyOfflineGrant(token,signer.publicConfig,{...expected,audience:'agrigest-offline-v1:'+'b'.repeat(20)}),/SCOPE_MISMATCH/);
 assert.equal(JSON.stringify(token).includes(secret),false);assert.equal(JSON.stringify(signer.publicConfig).includes('"d"'),false);
});
test('new web release retains the prior exact origin without accepting arbitrary previews',async()=>{
 const first='https://'+'b'.repeat(24)+'--agrigeest.netlify.app',second='https://'+'c'.repeat(24)+'--agrigeest.netlify.app',values={SUPABASE_URL:`https://${project}.supabase.co`,SUPABASE_ANON_KEY:'public-test',AGRIGEST_PROJECT_REF:project,AGRIGEST_OFFLINE_ENABLED:'true',AGRIGEST_OFFLINE_AUDIENCE:audience,AGRIGEST_OFFLINE_SIGNING_PRIVATE_JWK:JSON.stringify(privateJwk),AGRIGEST_OFFLINE_SIGNING_KID:signer.publicConfig.kid,AGRIGEST_OFFLINE_PORTAL:first,AGRIGEST_OFFLINE_ADDITIONAL_PORTAL:second};
 const h=await createHostedOfflineHandler(k=>values[k],()=>{throw Error('Preflight must not call backend');});
 for(const origin of [first,second,'https://localhost','tauri://localhost']){const r=await h(new Request('https://edge.test',{method:'OPTIONS',headers:{origin}}));assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);}
 assert.equal((await h(new Request('https://edge.test',{method:'OPTIONS',headers:{origin:'https://'+'d'.repeat(24)+'--agrigeest.netlify.app'}}))).status,403);
 const invalid=await createHostedOfflineHandler(k=>({...values,AGRIGEST_OFFLINE_ADDITIONAL_PORTAL:'https://attacker.test'})[k]);assert.equal((await invalid(request())).status,503);
});
test('server rejects incorrect tenant, identity, proof, overlong lease and excessive permissions before signing',async()=>{
 for(const change of [{sub:id(8)},{institution_id:id(8)},{source_license:id(8)},{installation:id(8)},{session_id:id(8)},{proof_hash:'bad'},{aud:'agrigest-local-pilot-offline'},{expires_at:issued+7*86400+1},{expires_at:issued-1},{issued_at:issued+600}]){
  let signed=false;const response=await handler({signer:{sign:async()=>{signed=true;}},authorize:async()=>({...payload(),...change})})(request());assert.equal(response.status,503);assert.equal(signed,false);
 }
 for(const module of ['inventory','operations','recommendations']){const p=payload();p.permissions[module]={read:true,write:true};assert.equal((await handler({authorize:async()=>p})(request())).status,503);}
});
test('cached inventory and operations are read only for permitted roles; field monitors cannot read them',async()=>{
 for(const role of ['owner','administrator','application_manager','consultant']){
  const p=payload();p.role=role;
  for(const module of ['inventory','operations'])p.permissions[module]={read:true,write:false};
  const response=await handler({authorize:async()=>p})(request());assert.equal(response.status,200);
  const token=await response.json(),decoded=JSON.parse(Buffer.from(token.payload,'base64url').toString());
  for(const module of ['inventory','operations'])assert.deepEqual(decoded.permissions[module],{read:true,write:false});
  for(const module of ['inventory','operations']){const excessive=structuredClone(p);excessive.permissions[module].write=true;assert.equal((await handler({authorize:async()=>excessive})(request())).status,503);}
 }
 for(const module of ['inventory','operations']){const p=payload();p.permissions[module]={read:true,write:false};assert.equal((await handler({authorize:async()=>p})(request())).status,503);}
});

test('denied or unavailable RPC never issues a grant; origins and streaming body size are checked',async()=>{
 for(const status of [401,403,500])assert.equal((await handler({authorize:async()=>{throw Object.assign(Error('private database detail'),{status});}})(request())).status,status===500?503:status);
 assert.equal((await handler({authenticate:async()=>null})(request())).status,401);
 assert.equal((await handler()(request(args,{origin:'https://foreign.test'}))).status,403);
 assert.equal((await handler()(request({...args,role:'owner'}))).status,400);
 assert.equal((await handler()(request({...args,p_secret:'x'.repeat(2000)}))).status,413);
 const preflight=await handler()(new Request('https://example.test',{method:'OPTIONS',headers:{origin}}));assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
});
test('hosted runtime forwards caller JWT and farm with public key, validates Auth, and never uses privileged credentials',async()=>{
 const config={SUPABASE_URL:`https://${project}.supabase.co`,SUPABASE_ANON_KEY:'public-test-key',AGRIGEST_PROJECT_REF:project,AGRIGEST_OFFLINE_ENABLED:'true',AGRIGEST_OFFLINE_AUDIENCE:audience,AGRIGEST_OFFLINE_SIGNING_PRIVATE_JWK:JSON.stringify(privateJwk),AGRIGEST_OFFLINE_SIGNING_KID:signer.publicConfig.kid};
 const jwt='x.'+Buffer.from(JSON.stringify({session_id:actor.sessionId})).toString('base64url')+'.x',calls=[];
 const fetchImpl=async(url,options)=>{calls.push({url,options});return Response.json(url.endsWith('/auth/v1/user')?{id:actor.id,email_confirmed_at:'2026-01-01'}:payload());};
 const runtime=await createHostedOfflineHandler(k=>config[k],fetchImpl);assert.equal((await runtime(request(args,{authorization:'Bearer '+jwt}))).status,200);assert.equal(calls.length,2);
 for(const c of calls){assert.equal(c.options.headers.apikey,'public-test-key');assert.equal(c.options.headers.Authorization,'Bearer '+jwt);assert.equal(c.options.redirect,'error');}
 assert.equal(calls[1].options.headers['x-agrigest-institution-id'],id(5));assert.deepEqual(JSON.parse(calls[1].options.body),args);
 for(const patch of [{AGRIGEST_OFFLINE_ENABLED:'false'},{SUPABASE_URL:'https://foreign.test'},{AGRIGEST_OFFLINE_SIGNING_KID:'bad'},{AGRIGEST_OFFLINE_AUDIENCE:'agrigest-local-pilot-offline'}]){const h=await createHostedOfflineHandler(k=>({...config,...patch})[k],()=>{throw Error('Must not connect');});assert.equal((await h(request())).status,503);}
 const deny=await createHostedOfflineHandler(k=>config[k],async()=>new Response(null,{status:401}));assert.equal((await deny(request(args,{authorization:'Bearer '+jwt}))).status,401);
});
