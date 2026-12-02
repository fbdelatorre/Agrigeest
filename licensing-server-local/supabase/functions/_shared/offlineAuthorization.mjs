const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const encode=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const modules=['areas','maps','inventory','operations','maintenance','monitoring','recommendations','rainfall','precision'];
const roles=['owner','administrator','application_manager','field_monitor','consultant'];
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');

// A chave fica no servidor. A assinatura usa o mesmo formato IEEE-P1363 do cliente.
export async function createOfflineSigner(privateJwk){
 if(!privateJwk||privateJwk.kty!=='EC'||privateJwk.crv!=='P-256'||!['x','y','d'].every(k=>typeof privateJwk[k]==='string'&&/^[a-zA-Z0-9_-]{43}$/.test(privateJwk[k])))throw Error('OFFLINE_KEY_NOT_CONFIGURED');
 const key=await crypto.subtle.importKey('jwk',privateJwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const jwk={kty:'EC',crv:'P-256',x:privateJwk.x,y:privateJwk.y},kid=await hash(JSON.stringify(jwk));
 return {publicConfig:{kid,jwk},async sign(value){const payload=encode(new TextEncoder().encode(JSON.stringify(value))),signature=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(payload));return {kid,payload,signature:encode(new Uint8Array(signature))};}};
}

export function createOfflineAuthorizationHandler({audience,signer,authenticate,authorize,allowedOrigins,now=()=>Date.now()}){
 if(typeof audience!=='string'||!/^agrigest(?:-local-pilot-offline|-offline-v1:[a-z]{20})$/.test(audience)||!signer?.sign||!Array.isArray(allowedOrigins)||allowedOrigins.some(o=>typeof o!=='string'||o==='*'))throw Error('OFFLINE_NOT_CONFIGURED');
 return async request=>{
  const origin=request.headers.get('origin'),headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin'};
  if(origin&&allowedOrigins.includes(origin)){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Headers']='authorization,apikey,content-type,x-client-info,x-application-name,x-agrigest-institution-id,x-supabase-api-version';headers['Access-Control-Allow-Methods']='POST,OPTIONS';}
  const reply=(status,error)=>new Response(JSON.stringify(error),{status,headers});
  if(origin&&!allowedOrigins.includes(origin))return reply(403,{error:'ORIGIN_NOT_ALLOWED'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return reply(405,{error:'METHOD_NOT_ALLOWED'});
  if(!/^Bearer [^\s]+$/i.test(request.headers.get('authorization')??''))return reply(401,{error:'SESSION_REQUIRED'});
  const institution=request.headers.get('x-agrigest-institution-id');if(!uuid(institution))return reply(403,{error:'FARM_ACCESS_REQUIRED'});
  let args;try{
   const reader=request.body?.getReader();if(!reader)throw Error();let size=0;const chunks=[];
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return reply(413,{error:'INVALID_OFFLINE_REQUEST'});}chunks.push(value);}
   const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}args=JSON.parse(new TextDecoder().decode(bytes));
   if(!args||Array.isArray(args)||Object.keys(args).some(k=>!['p_license','p_installation','p_secret'].includes(k))||!uuid(args.p_license)||!uuid(args.p_installation)||!/^[a-f0-9]{64}$/.test(args.p_secret??''))throw Error();
  }catch{return reply(400,{error:'INVALID_OFFLINE_REQUEST'});}
  let actor;try{actor=await authenticate(request);}catch{return reply(503,{error:'OFFLINE_UNAVAILABLE'});}
  if(!uuid(actor?.id)||!uuid(actor?.sessionId))return reply(401,{error:'SESSION_REQUIRED'});
  try{
   const p=await authorize(request,args),seconds=Math.floor(now()/1000);
   const valid=p?.version===1&&p.aud===audience&&p.sub===actor.id&&p.session_id===actor.sessionId&&p.institution_id===institution&&p.installation===args.p_installation&&p.source_license===args.p_license&&uuid(p.license_id)&&p.proof_hash===await hash(args.p_secret)&&roles.includes(p.role)&&typeof p.name==='string'&&p.name.length<=500&&Number.isSafeInteger(p.issued_at)&&Number.isSafeInteger(p.expires_at)&&Math.abs(p.issued_at-seconds)<=300&&p.expires_at>seconds&&p.expires_at>p.issued_at&&p.expires_at-p.issued_at<=7*86400;
   if(!valid)throw Error('INVALID_SERVER_AUTHORIZATION');
   if(!p.permissions||Object.keys(p.permissions).some(m=>!modules.includes(m)))throw Error('INVALID_SERVER_AUTHORIZATION');
   for(const module of modules){const permission=p.permissions[module];if(!permission||typeof permission.read!=='boolean'||typeof permission.write!=='boolean'||permission.write&&!permission.read)throw Error('INVALID_SERVER_AUTHORIZATION');
    const mayRead=['areas','monitoring','rainfall',...(p.role==='field_monitor'?[]:['recommendations','inventory','operations'])].includes(module),mayWrite=['monitoring','rainfall',...(p.role==='field_monitor'?[]:['recommendations'])].includes(module);
    if(permission.read&&!mayRead||permission.write&&!mayWrite)throw Error('INVALID_SERVER_AUTHORIZATION');}
   return reply(200,await signer.sign(p));
  }catch(error){return reply(error?.status===401?401:error?.status===403?403:503,{error:error?.status===401||error?.status===403?'OFFLINE_ACCESS_DENIED':'OFFLINE_UNAVAILABLE'});}
 };
}
