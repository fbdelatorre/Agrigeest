import test from 'node:test';import assert from 'node:assert/strict';
import {managerOperationAllowed} from '../licensing-manager/src/operationsPolicy.mjs';
test('administrative stage permits courtesy and prices but refuses paid activation and financial changes',()=>{
 for(const name of ['manager_access','admin_accounts','admin_set_plan_price','admin_set_extra_price','admin_pending_reactivations','admin_approve_reactivation'])assert.equal(managerOperationAllowed(name),true);
 assert.equal(managerOperationAllowed('admin_create_license',{p_amount:0,p_extras:0}),true);
 for(const args of [{p_amount:100,p_extras:0},{p_amount:0,p_extras:1},{}])assert.equal(managerOperationAllowed('admin_create_license',args),false);
 for(const p_action of ['grant_free','revoke_free'])assert.equal(managerOperationAllowed('admin_set_license',{p_action}),true);
 for(const p_action of ['activate_manual','cancel'])assert.equal(managerOperationAllowed('admin_set_license',{p_action}),false);
 for(const name of ['admin_record_payment','admin_void_payment','admin_set_test_mode','start_purchase','request_subscription_stop','admin_retry_billing_event','request_extra_change'])assert.equal(managerOperationAllowed(name),false);
});
