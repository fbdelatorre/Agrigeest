import type {snapshot} from './api';
export default function ReadOnlyManager({data,busy,refresh}:{data:Awaited<ReturnType<typeof snapshot>>;busy:boolean;refresh:()=>void}){
 const status=(value:string)=>({pending:'Pendente',active:'Ativa',cancelled:'Cancelada',reactivation_requested:'Reativação solicitada'}[value]??value);
 return <section className="panel"><h2>Homologação do gestor — consulta</h2><p>Esta versão permite conferir os registros e a proteção do acesso. Alterações de licença e cobrança não são oferecidas nesta tela.</p>
  <button disabled={busy} onClick={refresh}>Atualizar consulta</button>
  <section className="metrics"><div><span>Licenças carregadas</span><strong>{data.licenses.length}</strong></div><div><span>Pagamentos carregados</span><strong>{data.payments.length}</strong></div><div><span>Eventos carregados</span><strong>{data.events.length}</strong></div></section>
  <h2>Licenças</h2>{data.licenses.length?data.licenses.map(license=><article key={license.id}><strong>{license.label}</strong><p>{status(license.status)} · {license.kind==='farm'?'Propriedade':'Consultoria'} · {4+license.extras} usuários · {(license.kind==='farm'?6:5)+2*license.extras} aparelhos</p></article>):<p>Nenhuma licença registrada.</p>}
  <p>O histórico da organização fictícia de homologação é preservado. Nenhuma licença é ativada ao abrir esta página.</p>
 </section>;
}
