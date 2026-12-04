import test from 'node:test';import assert from 'node:assert/strict';
import {createSubscriptionProcessor} from '../licensing-server-local/supabase/functions/_shared/subscriptionChanges.mjs';
import {createAsaasClient} from '../licensing-server-local/supabase/functions/_shared/asaas.mjs';
import {pilotPlanStatus} from '../src/features/licensing/pilotPlans.ts';
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),future=()=>new Date(Date.now()+40*86400000).toISOString().slice(0,10);
test('plan status distinguishes paid access from renewal cancellation and expiry',()=>{
 assert.match(pilotPlanStatus({status:'active',active:true,cancel_at_period_end:true}),/Ativa.*renovação cancelada/);
 assert.match(pilotPlanStatus({status:'active',active:false,cancel_at_period_end:true}),/Período pago encerrado/);
 assert.equal(pilotPlanStatus({status:'active',active:true,cancel_at_period_end:false}),'Ativa');
});
test('paid-period reactivation resumes only at the paid-through date and is idempotent at the provider',async()=>{
 const next=future(),job={id:'job',lease:'lease',action:'resume',subscription_id:'sub_test',customer_id:'cus_test',period:'monthly',current_minor:30000};let status='INACTIVE',nextDueDate='2020-01-01',writes=0;const results=[];
 const worker=createSubscriptionProcessor({claim:async()=>job,prepareResume:async()=>({next_due_on:next}),finish:async(...args)=>results.push(args),provider:{getSubscription:async()=>({id:'sub_test',customer:'cus_test',cycle:'MONTHLY',value:300,status,nextDueDate}),resumeSubscription:async(id,date)=>{assert.equal(id,'sub_test');assert.equal(date,next);writes++;status='ACTIVE';nextDueDate=date;}}});
 assert.equal((await worker()).state,'processed');assert.equal(writes,1);assert.equal((await worker()).state,'processed');assert.equal(writes,1);assert.equal(results[0][2],'done');
});
test('a resume request never writes when paid access is invalid, expired or mismatched',async()=>{
 for(const mode of ['expired','refunded','wrong-value']){let writes=0;const worker=createSubscriptionProcessor({claim:async()=>({id:'job',lease:'lease',action:'resume',subscription_id:'sub_test',customer_id:'cus_test',period:'monthly',current_minor:30000}),prepareResume:async()=>{if(mode==='refunded')throw Error('RESUME_NOT_AUTHORIZED');return{next_due_on:mode==='expired'?today():future()};},finish:async()=>{},provider:{getSubscription:async()=>({id:'sub_test',customer:'cus_test',cycle:'MONTHLY',value:mode==='wrong-value'?999:300,status:'INACTIVE'}),resumeSubscription:async()=>{writes++;}}});assert.equal((await worker()).state,'review');assert.equal(writes,0);}
});
test('Asaas resume leaves amounts and issued invoices untouched and refuses immediate due dates',async()=>{
 const requests=[],client=createAsaasClient({apiKey:'fake',fetchImpl:async(url,options)=>{requests.push({url,options});return Response.json({id:'sub_test'});}});
 assert.throws(()=>client.resumeSubscription('sub_test',today()),/RESUME_DATE_REQUIRES_REVIEW/);
 await client.resumeSubscription('sub_test',future());assert.equal(requests.length,1);assert.equal(requests[0].options.method,'PUT');assert.deepEqual(JSON.parse(requests[0].options.body),{status:'ACTIVE',nextDueDate:future(),updatePendingPayments:false});
});
test('reactivation never resumes a subscription at a different next-cycle amount',async()=>{
 let writes=0;const worker=createSubscriptionProcessor({claim:async()=>({id:'job',lease:'lease',action:'resume',subscription_id:'sub_test',customer_id:'cus_test',period:'monthly',current_minor:40000}),prepareResume:async()=>({next_due_on:future(),amount_minor:30000}),finish:async()=>{},provider:{getSubscription:async()=>({id:'sub_test',customer:'cus_test',cycle:'MONTHLY',value:400,status:'INACTIVE'}),resumeSubscription:async()=>{writes++;}}});const result=await worker();assert.equal(result.state,'review');assert.equal(result.code,'RESUME_PRICE_REQUIRES_REVIEW');assert.equal(writes,0);
});
