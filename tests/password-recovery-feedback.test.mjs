import test from 'node:test';
import assert from 'node:assert/strict';
import {passwordRecoveryFeedback} from '../src/lib/passwordRecoveryFeedback.mjs';
test('email limit gives the server wait time and tells the user to check an earlier delivery',()=>{
 const result=passwordRecoveryFeedback({status:429,code:'over_email_send_rate_limit',message:'For security purposes, you can only request this after 35 seconds.'});
 assert.equal(result.waitSeconds,35);assert.match(result.message,/35 segundos/);assert.match(result.message,/pedido anterior/);assert.doesNotMatch(result.message,/conexão/);
 assert.equal(passwordRecoveryFeedback({status:429}).waitSeconds,60);
});
test('transport and provider errors remain distinct and never expose server details',()=>{
 assert.match(passwordRecoveryFeedback({status:500,message:'smtp-secret-do-not-show'}).message,/serviço de email/);
 assert.doesNotMatch(passwordRecoveryFeedback({status:500,message:'smtp-secret-do-not-show'}).message,/smtp-secret/);
 assert.match(passwordRecoveryFeedback(new TypeError('Failed to fetch')).message,/conexão/);
 assert.match(passwordRecoveryFeedback({code:'same_password'},true).message,/diferente/);
});
