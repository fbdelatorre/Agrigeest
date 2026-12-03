import test from 'node:test';
import assert from 'node:assert/strict';
import {createAsaasClient,createAsaasWebhookHandler,normalizeAsaasEvent,validateWebhookToken} from '../licensing-server-local/supabase/functions/_shared/asaas.mjs';
const secret='fictitious-webhook-secret-only-tests-1234567890';

test('production checkout requires an explicit trusted return page and callbacks never confirm payment',async()=>{
 const readOnly=createAsaasClient({environment:'production',enableProduction:true,apiKey:'fake',fetchImpl:async()=>Response.json({id:'pay_test'})});
 assert.equal((await readOnly.getPayment('pay_test')).id,'pay_test');
 await assert.rejects(readOnly.createRecurringCheckout({}),/PRODUCTION_CALLBACK_REQUIRED/);
 for(const callbackBaseUrl of ['http://127.0.0.1:48780/pilot-plans','https://evil.example/pilot-plans','https://agrigeest.netlify.app/login','https://agrigeest.netlify.app/pilot-plans?redirect=evil','https://user@agrigeest.netlify.app/pilot-plans'])assert.throws(()=>createAsaasClient({environment:'production',enableProduction:true,apiKey:'fake',callbackBaseUrl}),/INVALID_CALLBACK_TARGET/);
 const callbackBaseUrl='https://6b115d0b93ed291a616a8567--agrigeest.netlify.app/pilot-plans';
 let body;const api=createAsaasClient({environment:'production',enableProduction:true,apiKey:'fake',callbackBaseUrl,fetchImpl:async(url,options)=>{assert.equal(url,'https://api.asaas.com/v3/checkouts');body=JSON.parse(options.body);return Response.json({id:'checkout_test'});}});
 const result=await api.createRecurringCheckout({licenseId:'license',requestId:'request',label:'Plano',period:'monthly',amountMinor:1000,nextDueDate:'2026-12-03'});
 assert.equal(body.callback.successUrl,callbackBaseUrl+'?payment=processing');assert.equal(body.callback.cancelUrl,callbackBaseUrl+'?payment=cancelled');assert.equal(body.callback.expiredUrl,callbackBaseUrl+'?payment=expired');assert.equal(result.confirmed,false);
});

test('recovery payment listing uses a fixed API, bounded offset and encoded date filters',async()=>{
 let target;const api=createAsaasClient({apiKey:'fictitious',fetchImpl:async url=>{target=new URL(url);return Response.json({data:[],hasMore:false});}});
 await api.listRecentPayments({since:'2026-11-22',until:'2026-11-25',offset:100});assert.equal(target.origin,'https://api-sandbox.asaas.com');assert.equal(target.pathname,'/v3/payments');assert.equal(target.searchParams.get('dateCreated[ge]'),'2026-11-22');assert.equal(target.searchParams.get('dateCreated[le]'),'2026-11-25');assert.equal(target.searchParams.get('limit'),'100');assert.equal(target.searchParams.get('offset'),'100');
 assert.throws(()=>api.listRecentPayments({since:'2026-11-22&customer=other',until:'2026-11-25'}),/INVALID_PAYMENT_SCAN/);assert.throws(()=>api.listRecentPayments({since:'2026-11-22',until:'2026-11-25',offset:500}),/INVALID_PAYMENT_SCAN/);
});
test('Asaas recurring checkout uses hosted credit-card collection and never treats callback as payment confirmation',async()=>{
 const requests=[];const api=createAsaasClient({apiKey:'fictitious-api-key',fetchImpl:async(url,options)=>{requests.push({url,options});return Response.json({id:'131ca662-56c8-4479-b5b3-fd61a413fce7'});}});
 const result=await api.createRecurringCheckout({licenseId:'license-1',requestId:'request-1',label:'Plano consultoria',period:'annual',amountMinor:120000,nextDueDate:'2026-12-01'});
 assert.equal(requests[0].url,'https://api-sandbox.asaas.com/v3/checkouts');
 const body=JSON.parse(requests[0].options.body);
 assert.deepEqual(body.billingTypes,['CREDIT_CARD']);assert.deepEqual(body.chargeTypes,['RECURRENT']);assert.equal(body.subscription.cycle,'YEARLY');assert.equal(body.items[0].value,1200);assert.equal(body.externalReference,'license-1:request-1');
 assert.equal(requests[0].options.headers.access_token,'fictitious-api-key');assert.equal(requests[0].options.redirect,'error');assert.equal(result.confirmed,false);
 assert.equal(new URL(result.url).origin,'https://sandbox.asaas.com');assert.ok(body.callback.successUrl.includes('payment=processing'));
 await api.createRecurringCheckout({licenseId:'x',requestId:'long-name',label:'😀'.repeat(25)+' Fazenda de nome extenso',period:'monthly',amountMinor:1000,nextDueDate:'2026-12-01'});
 const longName=JSON.parse(requests[1].options.body).items[0].name;assert.ok(longName.length<=30);assert.ok(!/[\uD800-\uDBFF]$/.test(longName),'Não corta um par Unicode ao limitar o nome exigido pela API');
 assert.throws(()=>api.getPayment('../customers'),/INVALID_PROVIDER_ID/);
 await assert.rejects(api.createRecurringCheckout({licenseId:'x',requestId:'y',label:'Plano',period:'monthly',amountMinor:0,nextDueDate:'2026-12-01'}),/INVALID_AMOUNT/);
 assert.throws(()=>createAsaasClient({environment:'production',apiKey:'fictitious'}),/ASAAS_PRODUCTION_NOT_ENABLED/);
 const failed=createAsaasClient({apiKey:'private-do-not-print',fetchImpl:async()=>new Response('private-do-not-print',{status:401})});
 await assert.rejects(failed.getPayment('pay_123'),error=>error.message==='ASAAS_REQUEST_FAILED_HTTP_401');
});
test('Asaas webhook authenticates before reading, persists before HTTP 200 and excludes card/personal details',async()=>{
 assert.equal(await validateWebhookToken(secret,secret),true);assert.equal(await validateWebhookToken('wrong',secret),false);assert.equal(await validateWebhookToken('', ''),false);
 const event={id:'evt_unit_1',event:'PAYMENT_RECEIVED',payment:{id:'pay_unit_1',subscription:'sub_unit_1',value:100,status:'RECEIVED',customer:'cus_unit_1',creditCard:{number:'DO-NOT-STORE'},cpfCnpj:'DO-NOT-STORE'}};
 const cleaned=normalizeAsaasEvent(event);assert.ok(!JSON.stringify(cleaned).includes('DO-NOT-STORE'));
 const saved=new Map();let calls=0;
 const handler=createAsaasWebhookHandler({secret,enqueue:async e=>{calls++;saved.set(e.id,e);}});
 const request=(token=secret,body=JSON.stringify(event))=>new Request('http://localhost/webhook',{method:'POST',headers:{'asaas-access-token':token},body});
 assert.equal((await handler(request('wrong'))).status,401);assert.equal(calls,0);
 assert.equal((await handler(request())).status,200);assert.equal((await handler(request())).status,200);assert.equal(saved.size,1);
 assert.equal((await handler(request(secret,'not-json'))).status,400);
 assert.equal((await handler(request(secret,'x'.repeat(262145)))).status,413);
 assert.equal((await handler(new Request('http://localhost/webhook'))).status,405);
 const unavailable=createAsaasWebhookHandler({secret,enqueue:async()=>{throw Error('Database unavailable');}});
 assert.equal((await unavailable(request())).status,503,'Never acknowledge an event before durable storage');
 const unconfigured=createAsaasWebhookHandler({secret:'',enqueue:async()=>{throw Error('not called');}});
 assert.equal((await unconfigured(request())).status,503);
});
