import {parsePortalList} from '../_shared/portalList.mjs';
import {holdHostedLicensing,inactiveHostedHandler,licensingServerValue} from '../_shared/hostedGate.mjs';
import {createResendInvitationSender,invitationPortal} from '../_shared/teamMail.mjs';
import {createTeamInviteHandler} from '../_shared/teamInvites.mjs';

async function start(){
 const serverValue=(name:string)=>licensingServerValue(key=>Deno.env.get(key),name);
 if(holdHostedLicensing(name=>Deno.env.get(name),'team-invite')){Deno.serve(inactiveHostedHandler);return;}
const url=Deno.env.get('SUPABASE_URL')??'',host=new URL(url),publicKey=Deno.env.get('SUPABASE_ANON_KEY')??'',key=Deno.env.get('SUPABASE_SECRET_KEY')??Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
const localOnly=['kong','127.0.0.1','localhost'].includes(host.hostname)&&serverValue('ASAAS_ENV')==='sandbox'&&serverValue('ASAAS_ENABLE_PRODUCTION')!=='true';
const commercial=Deno.env.get('AGRIGEST_TEAM_MAIL_ENABLED')==='true'&&!localOnly&&/^[a-z]{20}$/.test(Deno.env.get('AGRIGEST_PROJECT_REF')??'')&&url==='https://'+Deno.env.get('AGRIGEST_PROJECT_REF')+'.supabase.co';
let remoteSend:ReturnType<typeof createResendInvitationSender>|undefined;
const configuredPortal=serverValue('INVITATION_PORTAL')??invitationPortal;
if(commercial){try{remoteSend=createResendInvitationSender({apiKey:serverValue('RESEND_API_KEY'),from:serverValue('TEAM_MAIL_FROM')});}catch{/* Missing credentials keep the endpoint disabled. */}}
async function rpc(name:string,args:unknown,bearer?:string){const headers:Record<string,string>={apikey:bearer?publicKey:key,'Content-Type':'application/json','Content-Profile':'licensing'};if(bearer)headers.Authorization=bearer;else if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;
 const r=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok){const b=await r.json().catch(()=>null);throw Error(typeof b?.message==='string'&&/^[A-Z_]{1,80}$/.test(b.message)?b.message:'TEAM_DATABASE_UNAVAILABLE');}return r.status===204?null:r.json();}
Deno.serve(createTeamInviteHandler({localOnly,commercial:commercial&&!!remoteSend,portalUrl:commercial&&remoteSend?configuredPortal:undefined,callerPortal:commercial&&remoteSend?serverValue('INVITATION_CALLER_PORTAL'):undefined,additionalCallerPortal:commercial&&remoteSend?serverValue('INVITATION_ADDITIONAL_CALLER_PORTAL'):undefined,billingCallerPortal:commercial&&remoteSend?serverValue('INVITATION_BILLING_CALLER_PORTAL'):undefined,extraCallerPortals:commercial&&remoteSend?parsePortalList(serverValue('INVITATION_EXTRA_CALLER_PORTALS')):[],secret:serverValue('TEAM_INVITE_SECRET'),
 authenticate:async(request:Request)=>{const bearer=request.headers.get('authorization');if(!bearer?.startsWith('Bearer '))return null;const r=await fetch(url+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:bearer},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)return null;return (await r.json()).id??null;},
 create:(request:Request,args:unknown)=>rpc('workspace_invite',args,request.headers.get('authorization')??''),
 markDelivery:(id:string,sent:boolean)=>rpc('workspace_mark_delivery',{p_invite:id,p_sent:sent}),
 send:async(message:{email:string;subject:string;text:string;invitationId:string})=>{if(commercial&&remoteSend)return remoteSend(message);if(!localOnly)throw Error('LOCAL_MAIL_ONLY');const r=await fetch('http://supabase_inbucket_agrigest-licensing-local:8025/api/v1/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({From:{Email:'convites@agrigest.test',Name:'AgriGest'},To:[{Email:message.email}],Subject:message.subject,Text:message.text}),redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('LOCAL_MAIL_UNAVAILABLE');await r.body?.cancel();},
}));

}
await start();
