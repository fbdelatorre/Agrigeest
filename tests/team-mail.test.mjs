import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createResendInvitationSender,invitationPortal} from '../licensing-server-local/supabase/functions/_shared/teamMail.mjs';
import {createTeamInviteHandler} from '../licensing-server-local/supabase/functions/_shared/teamInvites.mjs';
test('Android and exact operational web portal can request invitations without allowing arbitrary preview origins',async()=>{
 const portal='https://'+'b'.repeat(24)+'--agrigeest.netlify.app/convite',caller='https://'+'c'.repeat(24)+'--agrigeest.netlify.app/convite';
 const extra='https://'+'e'.repeat(24)+'--agrigeest.netlify.app/convite',handler=createTeamInviteHandler({commercial:true,localOnly:false,portalUrl:portal,callerPortal:caller,additionalCallerPortal:extra,secret:'test-only-'.repeat(5),authenticate:async()=>null});
 for(const origin of ['https://localhost','http://localhost','capacitor://localhost',new URL(caller).origin,new URL(portal).origin,new URL(extra).origin]){const response=await handler(new Request('https://edge.test',{method:'OPTIONS',headers:{Origin:origin}}));assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),origin);}
 assert.equal((await handler(new Request('https://edge.test',{method:'OPTIONS',headers:{Origin:'https://'+'d'.repeat(24)+'--agrigeest.netlify.app'}}))).status,403);
 assert.throws(()=>createTeamInviteHandler({commercial:true,localOnly:false,portalUrl:portal,callerPortal:'https://attacker.test/convite'}),/UNTRUSTED_INVITATION_CALLER/);
});
import {isTrustedInvitationPortal} from '../licensing-server-local/supabase/functions/_shared/invitationPortal.mjs';
test('invitation preview portal is restricted to the owned site and exact route',()=>{
 assert.equal(isTrustedInvitationPortal('https://'+'a'.repeat(24)+'--agrigeest.netlify.app/convite'),true);
 for(const url of ['https://attacker--agrigeest.netlify.app/convite','https://'+'a'.repeat(24)+'--agrigeest.netlify.app.attacker.test/convite','https://'+'a'.repeat(24)+'--agrigeest.netlify.app/convite?next=foreign','https://'+'a'.repeat(24)+'--agrigeest.netlify.app/elsewhere'])assert.equal(isTrustedInvitationPortal(url),false);
});
test('commercial invitation preflight permits the headers actually sent by the application',async()=>{
 const portal='https://'+'a'.repeat(24)+'--agrigeest.netlify.app/convite';
 const handler=createTeamInviteHandler({commercial:true,localOnly:false,portalUrl:portal,secret:'unit-test-secret-'.repeat(4),authenticate:async()=>{throw Error('Preflight must not authenticate');}});
 const requested=['authorization','apikey','content-type','x-client-info','x-application-name','x-agrigest-institution-id','x-supabase-api-version'];
 const response=await handler(new Request('https://edge.example.test',{method:'OPTIONS',headers:{Origin:new URL(portal).origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':requested.join(',')}}));
 assert.equal(response.status,204);const allowed=response.headers.get('Access-Control-Allow-Headers').split(',').map(s=>s.trim().toLowerCase());for(const header of requested)assert.ok(allowed.includes(header),header);
 const foreign=await handler(new Request('https://edge.example.test',{method:'OPTIONS',headers:{Origin:'https://foreign.example.test','Access-Control-Request-Headers':'x-application-name'}}));assert.equal(foreign.status,403);assert.equal(foreign.headers.get('Access-Control-Allow-Origin'),null);
});
const credentials={apiKey:'re_unit_test_only',from:'acesso@xn--dzsoluoesagricolas-dvb.com.br'};
test('Resend transport pins provider, sender and retry key; never exposes provider secrets',async()=>{
 const calls=[],id=randomUUID();
 const send=createResendInvitationSender({...credentials,fetchImpl:async(url,options)=>{calls.push({url,options});return Response.json({id:randomUUID()});}});
 const message={email:'recipient@example.test',subject:'Convite',text:'Example',invitationId:id};
 await send(message);await send(message);
 assert.equal(calls[0].url,'https://api.resend.com/emails');
 assert.equal(calls[0].options.redirect,'error');
 assert.equal(calls[0].options.headers['Idempotency-Key'],calls[1].options.headers['Idempotency-Key']);
 assert.deepEqual(JSON.parse(calls[0].options.body).to,['recipient@example.test']);
 await assert.rejects(send({...message,email:'a@example.test,b@example.test'}),/INVALID_INVITATION_MAIL/);
 const failing=createResendInvitationSender({...credentials,fetchImpl:async()=>Response.json({secret:'never expose'},{status:401})});
 await assert.rejects(failing(message),/^Error: TEAM_MAIL_UNAVAILABLE$/);
 assert.throws(()=>createResendInvitationSender({...credentials,from:'a@attacker.test'}),/TEAM_MAIL_NOT_CONFIGURED/);
});
test('commercial invitations keep authenticated RPC authority, trusted registration and recoverable delivery',async()=>{
 const id=randomUUID(),body={organization_id:randomUUID(),request_id:randomUUID(),email:'new@example.test',role:'field_monitor',farms:[],consultancy_id:null};
 let mail,marks=[];
 const config={commercial:true,localOnly:false,portalUrl:invitationPortal,secret:'unit-only-'.repeat(5),authenticate:async()=> 'owner',
 create:async()=>({id,email:body.email,role:body.role,organization:'Farm',registered:false,delivery:'pending'}),
 markDelivery:async(...args)=>marks.push(args),send:async value=>{mail=value;}};
 const request=origin=>new Request('https://example.test/invite',{method:'POST',headers:{Origin:origin},body:JSON.stringify(body)});
 const handler=createTeamInviteHandler(config);
 assert.equal((await handler(request('https://agrigeest.netlify.app'))).status,200);
 const link=new URL(mail.text.match(/https:\/\/\S+/)[0]);assert.equal(link.origin,'https://agrigeest.netlify.app');assert.equal(link.pathname,'/convite');
 assert.equal(link.searchParams.get('cadastro'),'1');assert.equal(link.searchParams.has('token'),false);assert.match(link.hash,/token=/);
 assert.equal(mail.invitationId,id);assert.doesNotMatch(mail.text,/teste local/);assert.deepEqual(marks,[[id,true]]);
 assert.equal((await handler(request('http://127.0.0.1:4180'))).status,403);
 assert.equal((await createTeamInviteHandler({...config,authenticate:async()=>null})(request('https://agrigeest.netlify.app'))).status,401);
 marks=[];const failed=await createTeamInviteHandler({...config,send:async()=>{throw Error('secret');}})(request('https://agrigeest.netlify.app'));
 assert.equal(failed.status,202);assert.deepEqual(marks,[[id,false]]);assert.doesNotMatch(await failed.text(),/secret/);
 assert.throws(()=>createTeamInviteHandler({...config,portalUrl:'https://attacker.test/convite'}),/UNTRUSTED_INVITATION_PORTAL/);
});
