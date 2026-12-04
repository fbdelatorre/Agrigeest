import {createOfflineSigner,createOfflineAuthorizationHandler} from './offlineAuthorization.mjs';
import {parsePortalList} from './portalList.mjs';
export async function createHostedOfflineHandler(env,fetchImpl=fetch){
// Somente chave pública + JWT do usuário nas consultas. Nunca usar service_role para autorizar.
const target=env('SUPABASE_URL')??'',publicKey=env('SUPABASE_ANON_KEY')??'';
const audience=env('AGRIGEST_OFFLINE_AUDIENCE')??'',enabled=env('AGRIGEST_OFFLINE_ENABLED')==='true';
const project=env('AGRIGEST_PROJECT_REF')??'';
const origins=['https://agrigeest.netlify.app','tauri://localhost','http://tauri.localhost','https://tauri.localhost','http://localhost','https://localhost','capacitor://localhost'];
let extraPortals;try{extraPortals=parsePortalList(env('AGRIGEST_OFFLINE_EXTRA_PORTALS'));}catch{return async()=>Response.json({error:'OFFLINE_NOT_CONFIGURED'},{status:503});}
for(const portal of [env('AGRIGEST_OFFLINE_PORTAL'),env('AGRIGEST_OFFLINE_ADDITIONAL_PORTAL'),env('AGRIGEST_OFFLINE_BILLING_PORTAL'),...extraPortals]){
if(portal){try{const url=new URL(portal);if(url.protocol!=='https:'||!/^[a-f0-9]{24}--agrigeest\.netlify\.app$/.test(url.hostname)||url.pathname!=='/'||url.search||url.hash||url.username||url.password)throw Error();origins.push(url.origin);}catch{return async()=>Response.json({error:'OFFLINE_NOT_CONFIGURED'},{status:503,headers:{'Cache-Control':'no-store'}});}}}
let handler;
try{
 const url=new URL(target);if(!enabled||!/^[a-z]{20}$/.test(project)||url.href!==`https://${project}.supabase.co/`||audience!==`agrigest-offline-v1:${project}`||!publicKey)throw Error('OFFLINE_NOT_CONFIGURED');
 const signer=await createOfflineSigner(JSON.parse(env('AGRIGEST_OFFLINE_SIGNING_PRIVATE_JWK')??'null'));
 if(signer.publicConfig.kid!==env('AGRIGEST_OFFLINE_SIGNING_KID'))throw Error('OFFLINE_KEY_MISMATCH');
 handler=createOfflineAuthorizationHandler({audience,signer,allowedOrigins:origins,
  authenticate:async(request)=>{
   const bearer=request.headers.get('authorization');
   const response=await fetchImpl(url.origin+'/auth/v1/user',{headers:{apikey:publicKey,Authorization:bearer},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!response.ok){await response.body?.cancel();if(response.status>=500)throw Error('AUTH_UNAVAILABLE');return null;}
   const user=await response.json();if(!user.id||!user.email_confirmed_at)return null;
   // O Auth já validou este token. O session_id ainda será conferido pela RPC no banco.
   const part=bearer.slice(7).split('.')[1],claims=JSON.parse(atob(part.replace(/-/g,'+').replace(/_/g,'/')));
   return {id:user.id,sessionId:claims.session_id};
  },authorize:async(request,args)=>{
   const response=await fetchImpl(url.origin+'/rest/v1/rpc/operational_offline_authorization',{method:'POST',headers:{apikey:publicKey,Authorization:request.headers.get('authorization'),'Content-Type':'application/json','Content-Profile':'licensing','x-agrigest-institution-id':request.headers.get('x-agrigest-institution-id')},body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!response.ok){await response.body?.cancel();const error=new Error('OFFLINE_DENIED');error.status=response.status;throw error;}return response.json();
  }});
}catch{handler=async()=>Response.json({error:'OFFLINE_NOT_CONFIGURED'},{status:503,headers:{'Cache-Control':'no-store'}});}
return handler;
}
