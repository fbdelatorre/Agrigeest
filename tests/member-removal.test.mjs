import test from 'node:test';import assert from 'node:assert/strict';import {memberRemovalNotice} from '../src/features/licensing/memberRemoval.ts';
test('removal distinguishes preserved quotas, requested reduction and unconfirmed billing',()=>{
 const kept=memberRemovalNotice({removed:true,billing_requested:false,billing_error:false},false);assert.match(kept.message,/cota contratada foi mantida/);assert.ok(!kept.warning);
 const queued=memberRemovalNotice({removed:true,billing_requested:true,billing_error:false},true);assert.match(queued.message,/depende da confirmação do Asaas/);assert.ok(!queued.warning);
 for(const result of [{removed:true,billing_error:true},{removed:true,billing_requested:false},{removed:true}]){const warning=memberRemovalNotice(result,true);assert.equal(warning.warning,true);assert.match(warning.message,/NÃO foi cancelada/);assert.match(warning.message,/preservados/);}
 for(const value of [null,{},false,{removed:false}])assert.throws(()=>memberRemovalNotice(value,false),/MEMBER_REMOVAL_UNCONFIRMED/);
});
