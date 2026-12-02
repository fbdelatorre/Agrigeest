import {applicationReview} from './reviewMode';
import {reviewMessage,reviewRequestAllowed} from './reviewPolicy.mjs';
if(applicationReview){
 const original=globalThis.fetch.bind(globalThis),origin=new URL(import.meta.env.VITE_SUPABASE_URL).origin;
 globalThis.fetch=(input,init)=>reviewRequestAllowed(input,init,origin)?original(input,init):Promise.resolve(new Response(JSON.stringify({code:'HOMOLOGATION_READ_ONLY',message:reviewMessage}),{status:403,headers:{'Content-Type':'application/json'}}));
}
