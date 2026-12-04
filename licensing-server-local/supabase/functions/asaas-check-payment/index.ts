import {parsePortalList} from '../_shared/portalList.mjs';
import {holdHostedLicensing,inactiveHostedHandler,licensingServerValue} from '../_shared/hostedGate.mjs';
import {createAsaasClient} from '../_shared/asaas.mjs';import {createOwnerPaymentCheck} from '../_shared/ownerPaymentCheck.mjs';
import {billingAllowedOrigins} from '../_shared/billingPortal.mjs';

async function start(){
 const serverValue=(name:string)=>licensingServerValue(key=>Deno.env.get(key),name);
 if(holdHostedLicensing(name=>Deno.env.get(name),'checkout')){Deno.serve(inactiveHostedHandler);return;}
const url=Deno.env.get('SUPABASE_URL')??'',host=new URL(url);if(!['kong','127.0.0.1','localhost','qnhykflwwihdpahvktmb.supabase.co'].includes(host.hostname)||(host.hostname.endsWith('.supabase.co')&&host.protocol!=='https:'))throw Error('Invalid database target');
const key=Deno.env.get('SUPABASE_SECRET_KEY')??Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'',publicKey=Deno.env.get('SUPABASE_ANON_KEY')??'',environment=serverValue('ASAAS_ENV')??'sandbox',enableProduction=serverValue('ASAAS_ENABLE_PRODUCTION')==='true'||serverValue('ASAAS_CONTRACTING_ENABLED')==='true';
async function rpc(name:string,args:Record<string,unknown>){const headers:Record<string,string>={apikey:key,'Content-Type':'application/json','Content-Profile':'licensing'};if(!key.startsWith('sb_secret_'))headers.Authorization='Bearer '+key;const r=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok){const body=await r.json().catch(()=>null);throw Error(typeof body?.message==='string'&&/^[A-Z_]{1,100}$/.test(body.message)?body.message:'DATABASE_UNAVAILABLE');}return r.status===204?null:r.json();}
Deno.serve(createOwnerPaymentCheck({environment,enableProduction,allowedOrigins:billingAllowedOrigins(serverValue('ASAAS_CALLBACK_URL')||undefined,parsePortalList(serverValue('ASAAS_ADDITIONAL_CALLBACK_URLS'))),provider:createAsaasClient({environment,enableProduction,apiKey:serverValue('ASAAS_API_KEY')??''}),
 authenticate:async(request:Request)=>{const bearer=request.headers.get('authorization');if(!bearer?.startsWith('Bearer '))return null;const r=await fetch(url+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:bearer},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)return null;const user=await r.json();return user.id??null;},
 claim:(actor:string,license:string,env:string)=>rpc('claim_owner_payment_check',{p_actor:actor,p_license:license,p_environment:env}),enqueue:(env:string,event:unknown)=>rpc('ingest_asaas_event',{p_environment:env,p_event:event}),
 kick:async(event:string)=>{const token=serverValue('ASAAS_RECONCILE_TOKEN');if(!token)return;const r=await fetch(url+'/functions/v1/asaas-reconcile',{method:'POST',headers:{'Content-Type':'application/json','x-agrigest-worker-token':token},body:JSON.stringify({event_id:event}),redirect:'error',signal:AbortSignal.timeout(45000)});await r.body?.cancel();},
}));

}
await start();
