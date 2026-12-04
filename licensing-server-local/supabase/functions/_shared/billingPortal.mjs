import {isTrustedInvitationPortal} from './invitationPortal.mjs';
export function billingAllowedOrigins(callback,additional=[]){
 const origins=['https://agrigeest.netlify.app','tauri://localhost','http://tauri.localhost','https://tauri.localhost','http://localhost','https://localhost','capacitor://localhost'];
 if(!Array.isArray(additional)||additional.length>10)throw Error('INVALID_BILLING_PORTAL');
 for(const portal of additional){const url=new URL(portal);if(portal!==url.origin+'/pilot-plans'||!isTrustedInvitationPortal(url.origin+'/convite'))throw Error('INVALID_BILLING_PORTAL');origins.push(url.origin);}
 if(callback===undefined)return [...new Set(origins)];
 if(callback==='http://127.0.0.1:48780/pilot-plans')return [...origins,'http://127.0.0.1:4180','http://127.0.0.1:48780','http://127.0.0.1:5173'];
 const url=new URL(callback);
 if(callback!==url.origin+'/pilot-plans'||!isTrustedInvitationPortal(url.origin+'/convite'))throw Error('INVALID_BILLING_PORTAL');
 return [...new Set([...origins,url.origin])];
}
