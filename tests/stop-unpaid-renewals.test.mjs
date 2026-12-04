import test from 'node:test';import assert from 'node:assert/strict';import {stopUnpaidRenewals} from '../licensing-server-local/supabase/functions/_shared/stopUnpaidRenewals.mjs';
const cutoff=new Date(Date.now()+30*86400000).toISOString().slice(0,10),job={subscription_id:'sub_test',customer_id:'cus_test',renewal_cutoff:cutoff},row=(id,status='PENDING')=>({id,status,subscription:'sub_test',customer:'cus_test',dueDate:cutoff,deleted:false});
test('cancelling renewal closes only unpaid future invoices of the same contract and preserves paid ones',async()=>{
 const rows=new Map([['pay_future',row('pay_future')],['pay_paid',row('pay_paid','CONFIRMED')]]),deleted=[];
 const provider={listRenewalPayments:async(sub,date)=>{assert.equal(sub,job.subscription_id);assert.equal(date,cutoff);return{data:[...rows.values()].map(r=>({...r})),hasMore:false};},getPayment:async id=>({...rows.get(id)}),cancelUnpaidRenewal:async id=>{deleted.push(id);rows.get(id).deleted=true;},restorePayment:async()=>{throw Error('Unexpected restore');}};
 await stopUnpaidRenewals(provider,job);assert.deepEqual(deleted,['pay_future']);assert.equal(rows.get('pay_paid').deleted,false);await stopUnpaidRenewals(provider,job);assert.equal(deleted.length,1);
});
test('a receipt racing invoice cancellation is restored without refunding or charging again',async()=>{
 let invoice=row('pay_race'),restored=0;await stopUnpaidRenewals({listRenewalPayments:async()=>({data:[{...invoice}],hasMore:false}),getPayment:async()=>({...invoice}),cancelUnpaidRenewal:async()=>{invoice={...invoice,deleted:true,status:'CONFIRMED'};},restorePayment:async()=>{restored++;invoice.deleted=false;}},job);assert.equal(restored,1);assert.equal(invoice.status,'CONFIRMED');assert.equal(invoice.deleted,false);
});
test('foreign contracts, already paid receipts and incomplete scans cannot cancel unrelated invoices',async()=>{
 let deletes=0;const base={getPayment:async()=>null,cancelUnpaidRenewal:async()=>{deletes++;},restorePayment:async()=>{}};
 await assert.rejects(stopUnpaidRenewals({...base,listRenewalPayments:async()=>({data:[{...row('pay_other'),customer:'other'}],hasMore:false})},job),/RENEWAL_CONTRACT_MISMATCH/);
 await assert.rejects(stopUnpaidRenewals({...base,listRenewalPayments:async()=>({data:[],hasMore:true})},job),/RENEWAL_SCAN_REQUIRES_REVIEW/);
 await stopUnpaidRenewals({...base,listRenewalPayments:async()=>({data:[row('pay_done','RECEIVED')],hasMore:false})},job);assert.equal(deletes,0);
});
test('delayed processing keeps the original paid-through boundary instead of preserving an unpaid renewal that became overdue',async()=>{
 const original=new Date(Date.now()-2*86400000).toISOString().slice(0,10);let invoice={...row('pay_overdue','OVERDUE'),dueDate:original},removed=0;
 await stopUnpaidRenewals({listRenewalPayments:async(sub,date)=>{assert.equal(date,original);return{data:[{...invoice}],hasMore:false};},getPayment:async()=>({...invoice}),cancelUnpaidRenewal:async()=>{removed++;invoice.deleted=true;},restorePayment:async()=>{}},{...job,renewal_cutoff:original});assert.equal(removed,1);
});
