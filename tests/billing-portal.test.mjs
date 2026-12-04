import test from 'node:test';import assert from 'node:assert/strict';
import {billingAllowedOrigins} from '../licensing-server-local/supabase/functions/_shared/billingPortal.mjs';
import {holdHostedLicensing} from '../licensing-server-local/supabase/functions/_shared/hostedGate.mjs';
import {createCheckoutHandler} from '../licensing-server-local/supabase/functions/_shared/checkout.mjs';
test('commercial checkout permits only the configured preview plus trusted app origins',async()=>{
 const origin='https://6b115d0b93ed291a616a8567--agrigeest.netlify.app',origins=billingAllowedOrigins(origin+'/pilot-plans');assert.ok(origins.includes(origin));assert.ok(origins.includes('https://localhost'));assert.ok(!origins.includes('http://127.0.0.1:4180'));
 for(const value of ['https://other.example/pilot-plans',origin+'/login',origin+'/pilot-plans?redirect=evil','https://name:password@6b115d0b93ed291a616a8567--agrigeest.netlify.app/pilot-plans'])assert.throws(()=>billingAllowedOrigins(value));
 const handler=createCheckoutHandler({allowedOrigins:origins,authenticate:async()=>{throw Error('No auth during preflight');}});
 const response=await handler(new Request('https://edge.test',{method:'OPTIONS',headers:{origin,'Access-Control-Request-Headers':'x-application-name,x-supabase-api-version'}}));assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);assert.match(response.headers.get('Access-Control-Allow-Headers'),/x-application-name/);assert.match(response.headers.get('Access-Control-Allow-Headers'),/x-supabase-api-version/);
 const foreign=await handler(new Request('https://edge.test',{method:'OPTIONS',headers:{origin:'https://ffffffffffffffffffffffff--agrigeest.netlify.app'}}));assert.equal(foreign.status,403);
 const previous='https://111111111111111111111111--agrigeest.netlify.app';assert.ok(billingAllowedOrigins(origin+'/pilot-plans',[previous+'/pilot-plans']).includes(previous));assert.throws(()=>billingAllowedOrigins(origin+'/pilot-plans',['https://evil.example/pilot-plans']));
});
test('checkout enablement does not release unrelated hosted capabilities',()=>{
 const project='a'.repeat(20),env=name=>({SUPABASE_URL:'https://'+project+'.supabase.co',AGRIGEST_PROJECT_REF:project,AGRIGEST_HOSTED_CHECKOUT_ENABLED:'true'})[name];assert.equal(holdHostedLicensing(env,'checkout'),false);for(const capability of ['all','offline','team-invite','reconciliation'])assert.equal(holdHostedLicensing(env,capability),true);
});
