// pg_net queues contain only short-lived signatures, never the worker secret.
export async function verifyScheduledWorker(headers,secret,now=Date.now()){
 const timestamp=headers.get('x-agrigest-worker-time'),signature=headers.get('x-agrigest-worker-signature');
 if(typeof secret!=='string'||!/^\S{32,255}$/.test(secret)||!/^\d{13}$/.test(timestamp??'')||!/^[a-f0-9]{64}$/.test(signature??''))return false;
 const age=now-Number(timestamp);if(age< -5000||age>120000)return false;
 const encoder=new TextEncoder(),key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const bytes=Uint8Array.from(signature.match(/../g),v=>parseInt(v,16));
 return crypto.subtle.verify('HMAC',key,bytes,encoder.encode('agrigest-reconcile-v1\n'+timestamp));
}
