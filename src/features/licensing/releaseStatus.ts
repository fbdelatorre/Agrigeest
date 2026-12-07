import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
export type ReleaseStatus={mode:'beta'|'commercial';version:string;commercial_started_at:string|null;trial_available:boolean};
// Shared with the separate manager; do not import the agricultural app connection.
export function useReleaseStatus(client:SupabaseClient,enabled=true){
 const [status,setStatus]=useState<ReleaseStatus>(),[failed,setFailed]=useState(false);
 const refresh=useCallback(async()=>{if(!enabled)return;const r=await client.schema('licensing').rpc('release_status');if(r.error||!['beta','commercial'].includes(r.data?.mode)){setFailed(true);return;}setStatus(r.data);setFailed(false);},[client,enabled]);
 useEffect(()=>{let live=true;const read=()=>{if(live)void refresh();};read();window.addEventListener('focus',read);window.addEventListener('agrigest-release-refresh',read);const timer=setInterval(read,60000);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',read);window.removeEventListener('agrigest-release-refresh',read);};},[refresh]);
 return {status,failed,refresh};
}
