import {useState,type FormEvent} from 'react';
import {freeTestLicense,rpc,friendly,type snapshot} from './api';
function FreeTest({refresh,busy,active}:{refresh:()=>void;busy:boolean;active:boolean}){
 const [saving,setSaving]=useState(false),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 async function submit(event:FormEvent<HTMLFormElement>,action:'grant_free'|'revoke_free'){
  event.preventDefault();if(saving||busy)return;const values=new FormData(event.currentTarget),reason=String(values.get('reason')??'').trim(),date=String(values.get('until')??'');
  if(!window.confirm(action==='grant_free'?'Conceder cortesia somente à organização fictícia? Não haverá cobrança nem acesso agrícola.':'Retirar a cortesia da organização fictícia? O histórico será preservado.'))return;
  setSaving(true);setMessage('');setFailed(false);
  try{await rpc('admin_set_license',{p_id:freeTestLicense,p_action:action,p_until:action==='grant_free'?new Date(date+'T23:59:59').toISOString():null,p_reason:reason,p_request:crypto.randomUUID()});setMessage(action==='grant_free'?'Cortesia concedida à organização fictícia.':'Cortesia retirada; histórico preservado.');refresh();}catch(error){setFailed(true);setMessage(friendly(error));}finally{setSaving(false);}
 }
 return <section className="panel"><h3>Teste de licença gratuita</h3><p>Somente a organização fictícia deste cartão pode ser alterada nesta tela. Os controles de acesso agrícola e cobrança continuam desligados.</p>
  <form onSubmit={event=>void submit(event,'grant_free')}><label>Validade da cortesia<input name="until" type="date" required min={new Date(Date.now()+86400000).toISOString().slice(0,10)} defaultValue={new Date(Date.now()+7*86400000).toISOString().slice(0,10)}/></label><label>Motivo<input name="reason" required minLength={3} maxLength={1000} defaultValue="Homologação de cortesia — organização fictícia"/></label><button className="primary" disabled={busy||saving||active}>Conceder cortesia de teste</button></form>
  {active&&<form onSubmit={event=>void submit(event,'revoke_free')}><input name="reason" type="hidden" value="Encerramento da homologação de cortesia"/><button disabled={busy||saving}>Retirar cortesia de teste</button></form>}
  {message&&<p role={failed?'alert':'status'}>{message}</p>}
 </section>;
}
export default function ReadOnlyManager({data,busy,refresh}:{data:Awaited<ReturnType<typeof snapshot>>;busy:boolean;refresh:()=>void}){
 const status=(value:string)=>({pending:'Pendente',active:'Ativa',cancelled:'Cancelada',reactivation_requested:'Reativação solicitada'}[value]??value);
 return <section className="panel"><h2>Homologação do gestor — consulta</h2><p>{freeTestLicense?'Teste de cortesia liberado somente no cartão da organização fictícia. As demais licenças continuam em consulta.':'Esta versão permite conferir os registros e a proteção do acesso. Alterações de licença e cobrança não são oferecidas nesta tela.'}</p>
  <button disabled={busy} onClick={refresh}>Atualizar consulta</button>
  <section className="metrics"><div><span>Licenças carregadas</span><strong>{data.licenses.length}</strong></div><div><span>Pagamentos carregados</span><strong>{data.payments.length}</strong></div><div><span>Eventos carregados</span><strong>{data.events.length}</strong></div></section>
  <h2>Licenças</h2>{data.licenses.length?data.licenses.map(license=><article key={license.id}><strong>{license.label}</strong><p>{status(license.status)} · {license.kind==='farm'?'Propriedade':'Consultoria'} · {4+license.extras} usuários · {(license.kind==='farm'?6:5)+2*license.extras} aparelhos</p>{license.valid_until&&<p>Validade: {new Date(license.valid_until).toLocaleDateString('pt-BR')}</p>}{license.id===freeTestLicense&&<FreeTest refresh={refresh} busy={busy} active={license.status==='active'&&license.complimentary}/>}</article>):<p>Nenhuma licença registrada.</p>}
  {freeTestLicense&&<><h2>Histórico da cortesia de teste</h2>{data.events.filter(event=>event.license_id===freeTestLicense&&['grant_free','revoke_free'].includes(event.action)).map(event=><article key={event.id}><strong>{event.action==='grant_free'?'Cortesia concedida':'Cortesia retirada'}</strong><p>{new Date(event.created_at).toLocaleString('pt-BR')}{typeof event.details.reason==='string'?' · '+event.details.reason:''}</p></article>)}</>}
  <p>O histórico da organização fictícia de homologação é preservado. Nenhuma licença é ativada ao abrir esta página.</p>
 </section>;
}
