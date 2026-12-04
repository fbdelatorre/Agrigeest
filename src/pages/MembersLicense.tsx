import {Users,Smartphone,ShieldCheck,Mail,RefreshCw,ArrowUpRight,Building2,Info} from 'lucide-react';
import {LicenseMetric,LicenseSectionHeading,jumpToLicenseSection} from '../features/licensing/LicenseUi';
import {useCallback,useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {supabase,operationalPilot} from '../lib/supabase';
import {useAppContext} from '../context/AppContext';
import {usePilotAccess,usePilotControls} from '../features/licensing/OperationalPilotGate';
import OwnerDevices from '../features/licensing/OwnerDevices';
import {roleName,teamProblem} from '../features/licensing/team';
import '../features/licensing/ownerPlans.css';
import OperationalTeam,{type OperationalTeamData} from '../features/licensing/OperationalTeam';
import OperationalConsultants,{type ConsultantGrant} from '../features/licensing/OperationalConsultants';
import Select from '../components/ui/Select';
import {Link} from 'react-router-dom';
type Organization={id:string;license_id:string;active:boolean};
type Team=OperationalTeamData&{consultants:ConsultantGrant[]};
type DeviceOrganization={id:string;license_id:string;name:string;kind:string;owner:boolean};
export default function MembersLicense(){
 const access=usePilotAccess(),controls=usePilotControls(),{profile}=useAppContext();
 const [organization,setOrganization]=useState<Organization>(),[team,setTeam]=useState<Team>(),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const [deviceOrganizations,setDeviceOrganizations]=useState<DeviceOrganization[]>([]),[deviceLicense,setDeviceLicense]=useState('');
 const refresh=useCallback(async()=>{if(!access)return;setLoading(true);setError('');try{
  const client=supabase as unknown as SupabaseClient;
  const home=await client.schema('licensing').rpc('workspace_home');if(home.error)throw home.error;
  const devices=await client.schema('licensing').rpc('operational_device_licenses');if(devices.error)throw devices.error;
  const available=devices.data as DeviceOrganization[];setDeviceOrganizations(available);setDeviceLicense(id=>available.some(o=>o.license_id===id)?id:available[0]?.license_id??'');
  const org=(home.data.organizations as Organization[]).find(o=>o.license_id===access.license_id);setOrganization(org);
  if(access.role==='owner'&&org){const r=await client.schema('licensing').rpc('workspace_team',{p_org:org.id});if(r.error)throw r.error;setTeam(r.data);}else setTeam(undefined);
  await controls?.refresh();
 }catch(e){setError(teamProblem(e));}finally{setLoading(false);}},[access?.license_id,access?.role]);
 useEffect(()=>{void refresh();},[refresh]);
 if(!access||!profile)return null;
 const deviceOrganization=deviceOrganizations.find(o=>o.license_id===deviceLicense);
 const owner=access.role==='owner';
 const pending=team?.invitations.filter(i=>i.state==='pending').length;
 return <div className="license-page" data-members-license>
  <section className="license-hero">
   <div><p className="license-eyebrow">Equipe e acesso</p><h2>{access.name}</h2><p>{owner?'Cuide das pessoas e dos aparelhos que acessam sua fazenda.':'Confira sua função e solicite autorização para os aparelhos que você utiliza.'}</p><div className="mt-4 flex flex-wrap gap-2"><span className="license-badge"><ShieldCheck size={14} aria-hidden="true"/>{roleName(access.role)}</span>{organization&&<span className={'license-badge'+(organization.active?' is-active':'')}>{organization.active?'Licença ativa':'Somente consulta'}</span>}</div></div>
   <div className="license-hero-actions"><Link className="license-button license-button-primary" to="/pilot-plans">Ver plano e licenças<ArrowUpRight size={16} aria-hidden="true"/></Link><button className="license-button" disabled={loading||controls?.busy} onClick={()=>void refresh()}><RefreshCw size={16} className={loading?'animate-spin':''} aria-hidden="true"/>Atualizar permissões do aplicativo</button></div>
  </section>
  {error&&<p className="license-alert" role="alert">{error}</p>}
  <div className="license-metrics"><LicenseMetric icon={ShieldCheck} label="Sua função" value={roleName(access.role)} hint={owner?'Você gerencia os acessos da equipe':'Permissões definidas pelo proprietário'}/><LicenseMetric icon={Users} label="Vagas da equipe" value={team?team.used+' / '+team.limit:'—'} hint={team?'Inclui proprietário e convites pendentes':'Informações disponíveis ao proprietário'}/><LicenseMetric icon={Mail} label="Convites pendentes" value={pending??'—'} hint={team?'Aguardando aceite dos convidados':'Gerenciados pelo proprietário'}/></div>
  <nav className="license-jump-links" aria-label="Seções de membros e licença"><button onClick={()=>jumpToLicenseSection('license-team')}><Users size={16} aria-hidden="true"/>Equipe</button><button onClick={()=>jumpToLicenseSection('license-devices')}><Smartphone size={16} aria-hidden="true"/>Aparelhos</button>{owner&&<button onClick={()=>jumpToLicenseSection('license-consultants')}><Building2 size={16} aria-hidden="true"/>Consultorias</button>}</nav>
  <section className="license-panel" id="license-team">
   <LicenseSectionHeading icon={Users} title="Membros da equipe" description="Convites, funções e acessos das pessoas da fazenda." action={<Link className="license-link" to="/consultancy-team">Equipe da consultoria<ArrowUpRight size={14} aria-hidden="true"/></Link>}/>
   {team&&organization?<OperationalTeam org={organization.id} active={organization.active} team={team} ownerEmail={profile.email} refresh={refresh}/>:<div className="license-empty"><Users size={28} aria-hidden="true"/><p>{owner?'Consultando a equipe…':'A gestão da equipe fica com o proprietário. Sua função atual é '+roleName(access.role)+'.'}</p></div>}
   <div className="license-note"><ShieldCheck size={17} aria-hidden="true"/><p>{operationalPilot?'Convites e alterações utilizam esta cópia local de testes.':'Os acessos pertencem a esta fazenda e são conferidos pelo servidor.'} Somente o proprietário pode convidar, alterar funções e desligar funcionários.</p></div>
  </section>
  <section className="license-panel" id="license-devices">
   <LicenseSectionHeading icon={Smartphone} title="Aparelhos" description="Identifique cada instalação e acompanhe quem está utilizando a licença."/>
   {deviceOrganizations.length>1&&<Select label="Licença dos aparelhos" options={deviceOrganizations.map(o=>({value:o.license_id,label:o.name}))} value={deviceLicense} onChange={e=>setDeviceLicense(e.target.value)}/>}
   {deviceOrganization&&<p className="license-muted mb-4">{deviceOrganization.kind==='consultancy'?'Consultoria':'Fazenda'}: <strong>{deviceOrganization.name}</strong> · {deviceOrganization.owner?'Você pode autorizar os aparelhos desta licença.':'O proprietário precisa aprovar sua solicitação.'}</p>}
   <div className="owner-plans !p-0 !max-w-none [&_label]:flex-wrap [&_input]:!min-w-0 [&_input]:w-full break-words">{deviceOrganization?<OwnerDevices key={deviceLicense} client={supabase as unknown as SupabaseClient} connectionId={import.meta.env.VITE_SUPABASE_URL} userId={profile.id} licenseId={deviceLicense} member={!deviceOrganization.owner} operational expanded onChange={refresh}/>:<p className="license-muted">Consultando a licença dos aparelhos…</p>}</div>
   <div className="license-note"><Info size={17} aria-hidden="true"/><p>Cada aplicativo instalado ou navegador ocupa uma vaga. Depois da aprovação do proprietário, atualize as permissões para liberar as ações da sua função.</p></div>
  </section>
  {team&&organization&&owner&&<section className="license-panel" id="license-consultants"><LicenseSectionHeading icon={Building2} title="Consultorias da fazenda" description="Compartilhe o acesso somente com as consultorias que você convidar."/><OperationalConsultants org={organization.id} active={organization.active} grants={team.consultants} refresh={refresh}/></section>}
 </div>;
}
