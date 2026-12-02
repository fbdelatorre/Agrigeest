// Read-only export format. Never includes session, device proof or cached keys.
export function transitionInventory(userId,entries,at=new Date().toISOString()){
 if(!userId)throw Error('Conta necessária para conferir pendências.');
 const own=entries.filter(e=>e.userId===userId&&e.scope?.startsWith(userId+':')&&e.state!=='sent'&&!e.hidden);
 return {format:'agrigest-pending-records',version:1,exportedAt:at,userId,total:own.length,blocked:own.filter(e=>e.state==='blocked'||e.holdReason==='authorization').length,
  inconsistent:own.filter(e=>e.scope!==userId+':'+e.record?.institution_id).length,
  institutions:[...new Set(own.map(e=>e.record?.institution_id).filter(Boolean))],
  entries:own.map(e=>({scope:e.scope,id:e.id,kind:e.kind,userId:e.userId,createdAt:e.createdAt,state:e.state,...(e.reason?{reason:e.reason}:{}),...(e.holdReason?{holdReason:e.holdReason}:{}),record:e.record}))};
}
