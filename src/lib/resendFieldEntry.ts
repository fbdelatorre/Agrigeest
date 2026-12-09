import type {SupabaseClient} from '@supabase/supabase-js';
import {supabase,licensedApplication,pilotRequestInstitution} from './supabase';
import {readFieldQueue,writeFieldEntry,type QueueEntry} from './fieldQueue';
import {syncFieldSubmission} from './fieldData';
import {retryStoredFieldEntry} from './retryFieldEntry';
import {resumeApprovedDevices} from '../features/licensing/resumeDevice';
import {applicationReview} from './reviewMode';
import {monitoringCacheKey,monitoringMetadata,type MonitoringMetadata} from '../utils/monitoringStages';
import {readOfflineValue,writeOfflineValue} from '../hooks/useOfflineStorage';

export async function resendFieldEntry(entry:QueueEntry,userId:string){
 if(applicationReview)throw Error('REVIEW_READ_ONLY');
 if(!navigator.onLine)throw Error('CONNECTION_REQUIRED');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000),signal=controller.signal;
 const run=async()=>{
  const valid=await supabase.auth.getUser();
  if(valid.error||valid.data.user?.id!==userId)throw Error('SESSION_REQUIRED');
  const result=await retryStoredFieldEntry(entry,userId,licensedApplication?pilotRequestInstitution:entry.record.institution_id,{
   read:readFieldQueue,write:writeFieldEntry,
   session:async()=>{const r=await supabase.auth.getSession();return r.data.session?{userId:r.data.session.user.id,token:r.data.session.access_token}:null;},
   authorize:async(row,identity)=>{
    if(!licensedApplication)return true;
    const client=supabase as unknown as SupabaseClient;
    await resumeApprovedDevices(client,userId,signal);
    const module=row.kind==='report'?'monitoring':row.kind==='recommendation'?'recommendations':row.kind==='rainfall'?'rainfall':'precision';
    const allowed=await client.schema('licensing').rpc('operational_can',{p_institution:row.record.institution_id,p_module:module,p_write:true,p_author:userId}).setHeader('Authorization','Bearer '+identity.token).abortSignal(signal);
    if(allowed.error)throw allowed.error;
    return allowed.data===true;
   },
   sync:(row,identity)=>syncFieldSubmission(row,userId,identity.token,signal)
  });
  if(result==='sent'&&entry.kind==='report'){
   const key=monitoringCacheKey(entry.scope,entry.record.season_id),cached=readOfflineValue<MonitoringMetadata[]>(key,[]);
   if(!cached.some(row=>row.id===entry.id))writeOfflineValue(key,[...cached,monitoringMetadata({...entry.record,created_at:entry.createdAt})]);
  }
  if(typeof BroadcastChannel==='function'){const channel=new BroadcastChannel('agrigest-field:'+entry.scope);channel.postMessage({synced:result==='sent'});channel.close();}
  window.dispatchEvent(new Event('agrigest:field-queued'));
  return result;
 };
 try{return navigator.locks?await navigator.locks.request('agrigest-field:'+entry.scope,run):await run();}finally{clearTimeout(timer);}
}
