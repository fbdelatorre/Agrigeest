import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import Select from '../../components/ui/Select';
type Company={id:string;license_id:string;name:string;kind:string;period:string;extras:number;active:boolean;paid_until:string|null;payment_method:string};
type Quote={amount_minor:number;users:number;devices:number};
type Props={client:SupabaseClient;revision:unknown;busy:boolean;run:(task:()=>Promise<unknown>,success:string)=>Promise<void>;call:<T>(name:string,args:Record<string,unknown>,idempotent?:boolean)=>Promise<T>;checkout:(license:string)=>Promise<void>};
export default function CompanyPlanPurchase({client,revision,busy,run,call,checkout}:Props){
 const [companies,setCompanies]=useState<Company[]>([]),[selected,setSelected]=useState(''),[period,setPeriod]=useState('monthly'),[method,setMethod]=useState('PIX'),[quote,setQuote]=useState<Quote>(),[failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;void client.schema('licensing').rpc('owner_company_purchase_choices').then(r=>{if(!live)return;if(r.error){setFailed(true);return;}setCompanies(r.data??[]);setFailed(false);setSelected(id=>(r.data??[]).some((c:Company)=>c.id===id)?id:r.data?.[0]?.id??'');});return()=>{live=false;};},[client,revision]);
 const company=companies.find(c=>c.id===selected);
 if(failed)return <p role="alert">Não foi possível consultar suas empresas para contratação. Atualize os planos antes de continuar.</p>;
 if(!companies.length)return null;
 return <section data-company-purchase><h2>Continuar com sua fazenda ou consultoria</h2><p>Contrate para a empresa já cadastrada. Seus dados, membros e aparelhos permanecem no mesmo lugar.</p>
  <Select label="Empresa" value={selected} options={companies.map(c=>({value:c.id,label:c.name}))} onChange={e=>{setSelected(e.target.value);setQuote(undefined);}}/>
  {company&&<>{company.payment_method==='PIX'&&company.paid_until&&new Date(company.paid_until).getTime()>Date.now()?<p>Período já pago até {new Date(company.paid_until).toLocaleDateString('pt-BR')}. Não é necessário pagar novamente agora.</p>:<>
   <fieldset><legend>Período do plano</legend>{[['monthly','Mensal'],['annual','Anual']].map(([v,l])=><label key={v}><input type="radio" checked={period===v} onChange={()=>{setPeriod(v);setQuote(undefined);}}/>{l}</label>)}</fieldset>
   <fieldset><legend>Forma de pagamento</legend>{[['PIX','Pix — pagamento de cada período'],['CREDIT_CARD','Cartão de crédito — renovação recorrente']].map(([v,l])=><label key={v}><input type="radio" checked={method===v} onChange={()=>{setMethod(v);setQuote(undefined);}}/>{l}</label>)}</fieldset>
   <button disabled={busy} onClick={()=>void run(async()=>setQuote(await call<Quote>('quote_plan',{p_kind:company.kind,p_period:period,p_extras:company.extras})),'Valor consultado no servidor.')}>Consultar valor para esta empresa</button>
   {quote&&<><p>{quote.users} usuários · {quote.devices} aparelhos. Primeiro pagamento agora: <strong>{(quote.amount_minor/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong>. {method==='PIX'?'Pix não gera débito automático. A renovação exige novo pagamento.':'O cartão terá a renovação contratada no checkout.'}</p><button disabled={busy} onClick={()=>{if(!window.confirm('Contratar para '+company.name+' por '+(quote.amount_minor/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})+' por '+(period==='annual'?'ano':'mês')+'? O primeiro pagamento será feito agora no Asaas.'))return;void run(async()=>{const id=await call<string>('start_company_purchase',{p_organization:company.id,p_period:period,p_extras:company.extras,p_expected_minor:quote.amount_minor,p_method:method},true);await checkout(id);setQuote(undefined);},'Contratação preparada para sua empresa. Abra o link de pagamento abaixo.');}}>Contratar e pagar para esta empresa</button></>}
  </>}</>}
 </section>;
}
