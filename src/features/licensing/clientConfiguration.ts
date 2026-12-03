import {isTrustedInvitationPortal} from '../../../licensing-server-local/supabase/functions/_shared/invitationPortal.mjs';
type Env=Record<string,string|boolean|undefined>;
export function validateClientBuildEnvironment(env:Env){
 for(const [key,value] of Object.entries(env))if(value&&key.startsWith('VITE_')&&/PRIVATE|SECRET|SERVICE_ROLE/.test(key))throw Error('Segredo de servidor recusado no build do cliente.');
 for(const key of ['VITE_SUPABASE_ANON_KEY','VITE_LICENSING_PUBLIC_KEY']){const value=String(env[key]??'');if(value.startsWith('sb_secret_'))throw Error('Chave administrativa recusada no cliente.');if(value.startsWith('eyJ')){let role;try{role=JSON.parse(atob(value.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role;}catch{throw Error('Chave pública inválida.');}if(role!=='anon')throw Error('Chave administrativa recusada no cliente.');}}
 for(const field of ['VITE_LICENSING_OFFLINE_PUBLIC_KEY','VITE_PILOT_OFFLINE_PUBLIC_KEY'])if(env[field]){const key=JSON.parse(String(env[field]));if(key&&(key.jwk?.d||key.privateJwk||key.d))throw Error('Chave privada de assinatura recusada no build.');}
 licensingClientConfiguration(env);
}
export function profileCacheKey(user:string,institution?:string,api?:string){return institution?(api?'agrigest:licensed:profile:'+api+':':'agrigest:pilot:profile:')+user+':'+institution:'agrigest:v2:profile:'+user;}
export function licensingClientConfiguration(env:Env){
 const accountPortal=String(env.VITE_LICENSING_ACCOUNT_PORTAL??'https://agrigeest.netlify.app');
 if(!isTrustedInvitationPortal(accountPortal+'/convite'))throw Error('Portal de conta inválido.');
 const local=env.VITE_OPERATIONAL_PILOT==='true',commercial=env.VITE_LICENSING_COMMERCIAL==='true';
 if(local&&commercial)throw Error('Ambientes de licenciamento incompatíveis.');
 const api=local?'http://127.0.0.1:48721':String(env.VITE_SUPABASE_URL??env.VITE_LICENSING_URL??'');
 const environment=commercial?String(env.VITE_LICENSING_ENVIRONMENT??''):'sandbox';
 if(commercial){const project=String(env.VITE_LICENSING_PROJECT_REF??'');if(!/^[a-z]{20}$/.test(project)||api!==`https://${project}.supabase.co`||!['sandbox','production'].includes(environment))throw Error('Configuração comercial inválida.');}
 if(commercial&&env.VITE_LICENSING_OFFLINE_PUBLIC_KEY){const key=JSON.parse(String(env.VITE_LICENSING_OFFLINE_PUBLIC_KEY));if(!/^[a-f0-9]{64}$/.test(key?.kid)||key.jwk?.kty!=='EC'||key.jwk?.crv!=='P-256'||key.jwk?.d||!key.jwk?.x||!key.jwk?.y)throw Error('A chave offline do cliente deve ser pública.');}
 return {local,commercial,enabled:local||commercial,api,environment:environment as 'sandbox'|'production',audience:commercial?'agrigest-offline-v1:'+env.VITE_LICENSING_PROJECT_REF:'agrigest-local-pilot-offline',
  offlineKey:commercial?env.VITE_LICENSING_OFFLINE_PUBLIC_KEY:env.VITE_PILOT_OFFLINE_PUBLIC_KEY,
  billingEnabled:commercial&&env.VITE_LICENSING_BILLING_ENABLED==='true',accountPortal,inviteRedirect:commercial?accountPortal+'/convite':'http://127.0.0.1:48780/convite'};
}
