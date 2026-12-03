import test from 'node:test';import assert from 'node:assert/strict';import {createHmac} from 'node:crypto';
import {verifyScheduledWorker} from '../licensing-server-local/supabase/functions/_shared/scheduledWorker.mjs';
test('scheduled reconciliation uses expiring signatures without transmitting the worker secret',async()=>{
 const secret='test-only-worker-secret-1234567890123456789',now=Date.now();
 const headers=(time=now,key=secret)=>new Headers({'x-agrigest-worker-time':String(time),'x-agrigest-worker-signature':createHmac('sha256',key).update('agrigest-reconcile-v1\n'+time).digest('hex')});
 assert.equal(await verifyScheduledWorker(headers(),secret,now),true);
 assert.equal(await verifyScheduledWorker(headers(now-120001),secret,now),false);
 assert.equal(await verifyScheduledWorker(headers(now+6000),secret,now),false);
 assert.equal(await verifyScheduledWorker(headers(now,'another-key'),secret,now),false);
 assert.equal(await verifyScheduledWorker(new Headers(),secret,now),false);
 assert.ok(!JSON.stringify([...headers()]).includes(secret));
});
