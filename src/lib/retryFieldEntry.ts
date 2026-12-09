import type {QueueEntry} from './fieldQueue';

type Identity={userId:string;token:string};
type Dependencies={
 read:(scope:string)=>Promise<QueueEntry[]>;
 write:(entry:QueueEntry)=>Promise<unknown>;
 session:()=>Promise<Identity|null>;
 authorize:(entry:QueueEntry,identity:Identity)=>Promise<boolean>;
 sync:(entry:QueueEntry,identity:Identity)=>Promise<{state:'sent'}|{state:'retry'}|{state:'blocked';reason:QueueEntry['reason']}>;
};
export type RetryOutcome='sent'|'authorization'|'connection'|'parent'|'blocked';

/** Re-read under the same lock used by background sync. Never copy a draft to another farm. */
export async function retryStoredFieldEntry(target:QueueEntry,userId:string,institution:string|undefined,deps:Dependencies):Promise<RetryOutcome>{
 if(!institution||target.userId!==userId||target.scope!==userId+':'+institution||target.record.institution_id!==institution||target.id!==target.record.id)throw Error('ORIGIN_REQUIRED');
 const rows=await deps.read(target.scope);
 const entry=rows.find(row=>row.id===target.id);
 if(!entry||entry.hidden||entry.userId!==userId||entry.scope!==target.scope||entry.record.institution_id!==institution||entry.id!==entry.record.id)throw Error('RECORD_CHANGED');
 if(entry.state==='sent')return 'sent';
 const identity=await deps.session();
 if(!identity||identity.userId!==userId)throw Error('SESSION_REQUIRED');
 if(!await deps.authorize(entry,identity)){
  await deps.write({...entry,holdReason:'authorization'});return 'authorization';
 }
 if(entry.kind==='recommendation'){
  const parent=rows.find(row=>row.id===entry.record.report_id);
  if(parent&&parent.state!=='sent'){await deps.write({...entry,holdReason:'parent'});return 'parent';}
 }
 const fresh=await deps.session();
 if(!fresh||fresh.userId!==userId)throw Error('SESSION_REQUIRED');
 const result=await deps.sync(entry,fresh);
 if(result.state==='retry'){await deps.write({...entry,holdReason:'connection'});return 'connection';}
 await deps.write({...entry,...result,reason:result.state==='sent'?undefined:result.reason,holdReason:undefined});
 return result.state;
}
