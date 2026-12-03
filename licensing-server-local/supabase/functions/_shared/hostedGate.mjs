// Hosted rollout is opt-in. Local pilot behavior remains independent.
export function holdHostedLicensing(env,capability='all'){
 try{
  const url=new URL(env('SUPABASE_URL')??'');
  if(['kong','127.0.0.1','localhost'].includes(url.hostname)&&url.protocol==='http:')return false;
  const project=env('AGRIGEST_PROJECT_REF')??'';
  const enabled=env('AGRIGEST_HOSTED_LICENSING_ENABLED')==='true'||(capability==='team-invite'&&env('AGRIGEST_HOSTED_TEAM_INVITES_ENABLED')==='true')||(capability==='offline'&&env('AGRIGEST_HOSTED_OFFLINE_ENABLED')==='true')||(capability==='reconciliation'&&env('AGRIGEST_HOSTED_RECONCILIATION_ENABLED')==='true')||(capability==='checkout'&&env('AGRIGEST_HOSTED_CHECKOUT_ENABLED')==='true');
  return !(/^[a-z]{20}$/.test(project)&&url.href===`https://${project}.supabase.co/`&&enabled);
 }catch{return true;}
}
export function licensingServerValue(env,name){
 let local=false;try{const url=new URL(env('SUPABASE_URL')??'');local=['kong','127.0.0.1','localhost'].includes(url.hostname)&&url.protocol==='http:';}catch{}
 // Project secrets are shared by every function. Keep new provider credentials
 // separate so existing invitation/Sentinel functions cannot start using them.
 return env(local?name:'AGRIGEST_LICENSE_'+name);
}
export function inactiveHostedHandler(request){
 const origin=request.headers.get('origin');
 const origins=['https://agrigeest.netlify.app','tauri://localhost','http://tauri.localhost','https://tauri.localhost','http://localhost','https://localhost','capacitor://localhost'];
 const headers={'Cache-Control':'no-store','Vary':'Origin'};
 if(origin&&!origins.includes(origin))return Response.json({error:'ORIGIN_NOT_ALLOWED'},{status:403,headers});
 if(origin){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='authorization,apikey,content-type,x-client-info,x-application-name,x-agrigest-institution-id,x-agrigest-expected-environment,x-supabase-api-version';headers['Access-Control-Allow-Methods']='POST,OPTIONS';}
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='POST')return Response.json({error:'METHOD_NOT_ALLOWED'},{status:405,headers});
 return Response.json({error:'LICENSING_NOT_ENABLED'},{status:503,headers});
}
