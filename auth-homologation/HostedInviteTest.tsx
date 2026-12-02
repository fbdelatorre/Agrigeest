import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import type {Session,SupabaseClient} from '@supabase/supabase-js';
import {supabase} from '../src/lib/supabase';
import {requestKey} from '../src/lib/businessWrites';
import {teamProblem,roleName} from '../src/features/licensing/team';
import PilotInvite from '../src/pages/PilotInvite';
type Organization={id:string;name:string;owner:boolean;role:string};
export default function HostedInviteTest({session}:{session:Session|null}){
 const org=import.meta.env.VITE_INVITE_HOMOLOGATION_ORG_ID as string|undefined;
 const [organization,setOrganization]=useState<Organization>(),[email,setEmail]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
 const [incoming]=useState(()=>{try{return location.hash.includes('convite=')||!!sessionStorage.getItem('agrigest-incoming-invite:'+import.meta.env.VITE_SUPABASE_URL);}catch{return location.hash.includes('convite=');}});
 const client=supabase as unknown as SupabaseClient;
 useEffect(()=>{let live=true;setOrganization(undefined);if(session)void(async()=>{try{const r=await client.schema('licensing').rpc('workspace_home');if(r.error)throw r.error;if(live)setOrganization(r.data.organizations.find((o:Organization)=>o.id===org));}catch(e){if(live)setNotice(teamProblem(e));}})();return()=>{live=false;};},[session?.user.id,refresh,org]);
 if(!org)return <p>O convite hospedado ainda não foi preparado.</p>;
 const send=async()=>{if(busy)return;setBusy(true);setNotice('');try{
  const body={organization_id:org,email:email.trim().toLowerCase(),role:'field_monitor',farms:[],consultancy_id:null},key=await requestKey({hostedInvitationHomologation:body});
  const r=await client.functions.invoke('team-invite',{body:{...body,request_id:key.id}});
  if(r.error){let code='TEAM_INVITE_UNAVAILABLE';if(r.error.context instanceof Response)code=(await r.error.context.clone().json().catch(()=>null))?.error??code;throw Error(code);}
  if(r.data?.state==='email_failed'){setNotice('Convite reservado, mas o envio não foi confirmado. Tente novamente com o mesmo email.');return;}
  if(r.data?.state!=='sent')throw Error('TEAM_INVITE_UNAVAILABLE');key.acknowledge();setNotice('Convite encaminhado. Abra o email na conta convidada e aceite o vínculo de teste. A organização fictícia não concede acesso agrícola.');
 }catch(e){setNotice(teamProblem(e));}finally{setBusy(false);}};
 if(organization?.owner&&!incoming)return <section className="auth-card"><h1>Convite hospedado — teste</h1><p>{organization.name}</p><p>Disponível por até 24 horas. A licença permanece pendente; não há vínculo com talhões ou estoque.</p><form onSubmit={e=>{e.preventDefault();void send();}}>
  <label>Email da conta convidada<input type="email" required maxLength={254} disabled={busy} value={email} onChange={e=>setEmail(e.target.value)}/></label>
  <label>Função<input readOnly value="Monitor de campo"/></label><button disabled={busy}>{busy?'Enviando…':'Enviar convite de homologação'}</button>
 </form>{notice&&<p role="status">{notice}</p>}<Link to="/">Voltar ao teste de acesso</Link><button onClick={()=>void supabase.auth.signOut({scope:'local'})}>Sair desta conta</button></section>;
 return <><section className="auth-card"><h1>Convite hospedado — teste</h1><p>Este vínculo é apenas com uma organização fictícia, sem acesso agrícola. Nenhuma licença ou cobrança será ativada.</p>
  {organization&&!organization.owner&&<p role="status">Vínculo confirmado: {organization.name}. Função: {roleName(organization.role)}.</p>}
  {notice&&<p role="status">{notice}</p>}{session&&<button onClick={()=>setRefresh(value=>value+1)}>Conferir vínculo após aceitar</button>}
 </section><PilotInvite redirectTo={location.origin+'/convite'} homologation/></>;
}
