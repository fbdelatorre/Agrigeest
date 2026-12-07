import test from 'node:test';import assert from 'node:assert/strict';
import {createAsaasClient} from '../licensing-server-local/supabase/functions/_shared/asaas.mjs';
import {createReconciler} from '../licensing-server-local/supabase/functions/_shared/reconcile.mjs';
import {build} from 'esbuild';
test('the separate license manager does not load the agricultural app connection',async()=>{
 const bundle=await build({entryPoints:['licensing-manager/src/main.tsx'],bundle:true,write:false,metafile:true,format:'esm',loader:{'.css':'empty'},define:{'import.meta.env':JSON.stringify({VITE_LICENSING_COMMERCIAL:'true',VITE_LICENSING_URL:'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',VITE_LICENSING_PROJECT_REF:'aaaaaaaaaaaaaaaaaaaa',VITE_LICENSING_ENVIRONMENT:'production',VITE_LICENSING_PUBLIC_KEY:'sb_publishable_fixture'})}});
 assert.equal(Object.keys(bundle.metafile.inputs).some(path=>path.replaceAll('\\','/').endsWith('src/lib/supabase.ts')),false);
});
test('Pix checkout pays one period without a recurring card subscription',async()=>{
 let payload;const client=createAsaasClient({apiKey:'fictitious',fetchImpl:async(_url,args)=>{payload=JSON.parse(args.body);return Response.json({id:'checkout_pix_test'});}});
 await client.createRecurringCheckout({licenseId:'license',requestId:'request',label:'Fazenda de teste',period:'monthly',amountMinor:1234,nextDueDate:'2026-12-07',paymentMethod:'PIX'});
 assert.deepEqual(payload.billingTypes,['PIX']);assert.deepEqual(payload.chargeTypes,['DETACHED']);assert.equal(payload.items[0].value,12.34);assert.equal(payload.subscription,undefined);
 await assert.rejects(client.createRecurringCheckout({licenseId:'license',requestId:'request',label:'Teste',period:'monthly',amountMinor:100,nextDueDate:'2026-12-07',paymentMethod:'OTHER'}),/INVALID_PAYMENT_METHOD/);
});
test('Pix reconciliation reads authenticated payment facts, rejects forged amounts and never creates a subscription',async()=>{
 for(const mode of ['paid','pending','refunded','wrong-amount','missing-checkout']){
  let applied=0,finished;const raw={id:'pay_pix',customer:'cus_pix',billingType:'PIX',checkoutSession:mode==='missing-checkout'?null:'checkout_pix',value:mode==='wrong-amount'?1:10,status:mode==='pending'?'PENDING':mode==='refunded'?'REFUNDED':'RECEIVED',dueDate:'2026-12-07',paymentDate:mode==='pending'?null:'2026-12-07',refunds:mode==='refunded'?[{status:'DONE'}]:[]};
  const reconcile=createReconciler({claim:async()=>({event_id:'evt_pix',event_type:'PAYMENT_RECEIVED',lease:'lease',payload:{payment:{id:'pay_pix',value:99999,status:'RECEIVED'}}}),context:async(_e,sub,checkout)=>{assert.equal(sub,null);assert.equal(checkout,'checkout_pix');return{payment_method:'PIX',test_mode:true,amount_minor:1000,request_id:'request'};},provider:{getPayment:async()=>raw,getSubscription:async()=>{throw Error('SHOULD_NOT_CREATE_OR_READ_SUBSCRIPTION');}},apply:async(_e,_id,_lease,req,payment,subscription)=>{applied++;assert.equal(req,'request');assert.equal(payment.amount_minor,1000);assert.equal(payment.status,raw.status);assert.equal(subscription,null);return{changed:true};},finish:async(_e,_id,_lease,state)=>{finished=state;}});
  const result=await reconcile();assert.equal(applied,['wrong-amount','missing-checkout'].includes(mode)?0:1);assert.equal(result.state,['wrong-amount','missing-checkout'].includes(mode)?'review':'processed');if(!applied)assert.equal(finished,'review');
 }
});
