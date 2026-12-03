import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';

type Price={kind:string;period:string;amount_minor?:number;unit_minor?:number};
const money=(minor:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(minor/100);
export default function PlanPriceAvailability({client,kind,period,extras,onAvailability}:{client:SupabaseClient;kind:string;period:string;extras:string;onAvailability:(ready:boolean)=>void}){
 const [catalog,setCatalog]=useState<{plans:Price[];extras:Price[]}>(),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let live=true;setFailed(false);setCatalog(undefined);void(async()=>{try{
  const [plans,additional]=await Promise.all([client.schema('licensing').from('plan_prices').select('kind,period,amount_minor'),client.schema('licensing').from('extra_prices').select('kind,period,unit_minor')]);
  if(plans.error||additional.error)throw Error('CATALOG_UNAVAILABLE');if(live)setCatalog({plans:plans.data??[],extras:additional.data??[]});
 }catch{if(live)setFailed(true);}})();return()=>{live=false;};},[client,attempt]);
 const base=catalog?.plans.find(p=>p.kind===kind&&p.period===period)?.amount_minor,unit=catalog?.extras.find(p=>p.kind===kind&&p.period===period)?.unit_minor,quantity=Number(extras);
 const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0&&n<=1000000000;
 const ready=!!catalog&&valid(base)&&extras!==''&&Number.isInteger(quantity)&&quantity>=0&&quantity<=100&&(quantity===0||valid(unit))&&base+quantity*(unit??0)<=1000000000;
 useEffect(()=>{onAvailability(ready);},[ready,onAvailability]);
 if(failed)return <p role="alert">Não foi possível consultar os preços. Nenhuma contratação será enviada. <button type="button" onClick={()=>setAttempt(n=>n+1)}>Consultar preços novamente</button></p>;
 if(!catalog)return <p role="status">Consultando os preços disponíveis…</p>;
 if(!valid(base))return <p role="status">Este plano ainda não está disponível para contratação. O preço precisa ser definido pela administração.</p>;
 return <div className="plan-notice"><p>Plano base: <strong>{money(base)}</strong> por {period==='annual'?'ano':'mês'}.</p><p>{valid(unit)?<>Cada usuário adicional: {money(unit)} por {period==='annual'?'ano':'mês'}, com mais dois aparelhos.</>:<>Usuários adicionais ainda não estão disponíveis para este plano. Você pode contratar o plano base sem adicionais.</>}</p>{ready&&<p>Primeiro pagamento: <strong>{money(base+quantity*(unit??0))}</strong>, na contratação. O servidor confere novamente o valor antes de criar o pedido.</p>}</div>;
}
