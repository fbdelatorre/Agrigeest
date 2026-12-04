import type {SupabaseClient} from '@supabase/supabase-js';
import {supabase} from './supabase';
import {requestKey,writeErrorMessage} from './businessWrites';
export const inventoryNameKey=(name:string)=>name.trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
export async function totalInventoryWrite<T=unknown>(action:string,payload:object,requestId?:string):Promise<T>{
 const body={p_action:action,p_payload:payload},key=requestId?{id:requestId,acknowledge:()=>{}}:await requestKey(body);
 const {data,error}=await (supabase as unknown as SupabaseClient).rpc('total_inventory_write',{...body,p_request_id:key.id});
 if(error)throw new Error(writeErrorMessage(error));key.acknowledge();return data as T;
}
