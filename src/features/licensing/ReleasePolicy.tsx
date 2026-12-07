import {useCallback,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {supabase,licensedApplication} from '../../lib/supabase';
import {useAuth} from '../../hooks/useAuth';
import {requestKey} from '../../lib/businessWrites';
export type ReleaseStatus={mode:'beta'|'commercial';version:string;commercial_started_at:string|null;trial_available:boolean};
export function useReleaseStatus(client:SupabaseClient,enabled=true){
 const [status,setStatus]=useState<ReleaseStatus>(),[failed,setFailed]=useState(false);
 const refresh=useCallback(async()=>{if(!enabled)return;const r=await client.schema('licensing').rpc('release_status');if(r.error||!['beta','commercial'].includes(r.data?.mode)){setFailed(true);return;}setStatus(r.data);setFailed(false);},[client,enabled]);
 useEffect(()=>{let live=true;const read=()=>{if(live)void refresh();};read();window.addEventListener('focus',read);window.addEventListener('agrigest-release-refresh',read);const timer=setInterval(read,60000);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',read);window.removeEventListener('agrigest-release-refresh',read);};},[refresh]);
 return {status,failed,refresh};
}
export function ReleaseNotice(){
 const {session}=useAuth(),{status}=useReleaseStatus(supabase as unknown as SupabaseClient,licensedApplication&&!!session);
 if(!status)return null;
 return <aside role="status" className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-brand-900" data-release-notice>
  {status.mode==='beta'?<><strong>Versão beta · uso gratuito</strong><p>Estamos em testes com usuários reais. Novas contratações e cobranças estão desativadas durante o beta. O encerramento será informado aqui.</p></>:status.commercial_started_at?<><strong>O período beta terminou · versão comercial</strong><p>O titular deve acessar <Link className="underline font-semibold" to="/pilot-plans">Planos e licenças</Link> para conferir o plano e realizar o pagamento. Cortesias, testes ainda válidos e períodos já pagos são respeitados. Não há nova contratação automática.</p></>:null}
 </aside>;
}
export function EvaluationCompanySetup({client,onChange}:{client:SupabaseClient;onChange:()=>Promise<void>}){
 const {status,failed,refresh}=useReleaseStatus(client),[name,setName]=useState(''),[kind,setKind]=useState('farm'),[trial,setTrial]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const beta=status?.mode==='beta';
 return <section className="license-panel" data-evaluation-company><h2>Criar fazenda{beta?' ou consultoria no beta':''}</h2>
  <p>{beta?'Crie sua empresa gratuitamente durante os testes. Inclui quatro usuários; fazenda tem seis aparelhos e consultoria, cinco. O proprietário autoriza os aparelhos.':'Você pode testar sua primeira fazenda por 15 dias ou contratar um plano. O teste não pede cartão e não gera cobrança automática.'}</p>
  {failed&&<p role="alert">Não foi possível consultar a disponibilidade do teste. <button onClick={()=>void refresh()}>Tentar novamente</button></p>}
  <form onSubmit={async e=>{e.preventDefault();if(busy||!status)return;if(!beta&&!trial){document.getElementById('license-purchase')?.setAttribute('open','');document.getElementById('license-purchase')?.scrollIntoView({behavior:'smooth'});return;}setBusy(true);setNotice('');try{const args={p_name:name.trim(),p_kind:beta?kind:'farm',p_trial:!beta&&trial};const key=await requestKey({evaluationCompany:args});const r=await client.schema('licensing').rpc('create_evaluation_company',{...args,p_request:key.id});if(r.error)throw r.error;key.acknowledge();setNotice(beta?'Empresa criada no beta gratuito. Abra Membros e licença para autorizar os aparelhos.':'Fazenda criada. Seu teste de 15 dias começou; a data final aparece na licença.');setName('');await onChange();await refresh();}catch(error){const text=String((error as {message?:string}).message??error);setNotice(/EXISTING_COMPANY_USE_PLANS/.test(text)?'Você já possui uma empresa deste tipo. Use a licença existente abaixo; não é preciso recriar seus dados.':/TRIAL_ALREADY_USED/.test(text)?'Esta conta já utilizou seu teste gratuito. Escolha um plano para continuar.':'Não foi possível criar a empresa. Confira a conexão e atualize antes de tentar novamente.');}finally{setBusy(false);}}}>
   <label className="block mt-4">Nome da {kind==='consultancy'&&beta?'consultoria':'fazenda'}<input className="w-full mt-1 rounded-lg border p-3" required minLength={2} maxLength={150} value={name} onChange={e=>setName(e.target.value)}/></label>
   {beta&&<fieldset className="flex gap-4 my-3"><legend>Tipo de empresa</legend>{[['farm','Fazenda'],['consultancy','Consultoria']].map(([value,label])=><label key={value}><input type="radio" name="evaluation-kind" checked={kind===value} onChange={()=>setKind(value)}/>{label}</label>)}</fieldset>}
   {!beta&&<label className="flex gap-3 my-4"><input type="checkbox" checked={trial} disabled={!status?.trial_available} onChange={e=>setTrial(e.target.checked)}/><span>Testar gratuitamente por 15 dias{status?.trial_available===false?' — teste já utilizado nesta conta':''}</span></label>}
   <button className="license-button license-button-primary mt-3" disabled={busy||!status}>{busy?'Criando…':beta?'Criar empresa no beta gratuito':trial?'Começar teste de 15 dias':'Ver planos e pagar agora'}</button>
  </form>{notice&&<p role="status" className="license-note mt-3">{notice}</p>}
 </section>;
}
