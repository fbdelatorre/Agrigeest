import type {SupabaseClient} from '@supabase/supabase-js';
import {installationKey} from './offlineGrant';
import {licensingRuntime} from './clientRuntime';

/** Possession of a saved proof never creates an approval or a new request. */
export async function resumeApprovedDevices(client:SupabaseClient,userId:string,signal:AbortSignal){
 const sources=await client.schema('licensing').rpc('operational_device_licenses').abortSignal(signal);
 if(sources.error){if(sources.status===401)throw Error('SESSION_REQUIRED');if(sources.status===403)throw Error('ACCESS_DENIED');throw sources.error;}
 let resumed=false;
 for(const source of sources.data as {license_id:string}[]){
  let proof:{installation?:string;secret?:string}|null=null;
  try{proof=JSON.parse(localStorage.getItem(installationKey(userId,source.license_id,licensingRuntime.api))??'null');}catch{continue;}
  if(!/^[a-f0-9-]{36}$/i.test(proof?.installation??'')||!/^[a-f0-9]{64}$/.test(proof?.secret??''))continue;
  const r=await client.schema('licensing').rpc('resume_device',{p_license:source.license_id,p_installation:proof!.installation,p_secret:proof!.secret}).abortSignal(signal);
  if(r.error){if(r.status===401)throw Error('SESSION_REQUIRED');if(r.status===403)throw Error('ACCESS_DENIED');throw r.error;}
  resumed ||= r.data===true;
 }
 return resumed;
}
