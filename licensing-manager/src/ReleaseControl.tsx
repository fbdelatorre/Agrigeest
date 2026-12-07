import {useCallback,useEffect,useState} from 'react';
import {rpc,friendly} from './api';
type Policy={mode:'beta'|'commercial';version:string;pending_stops:number;commercial_started_at:string|null};
export default function ReleaseControl(){
 const [policy,setPolicy]=useState<Policy>(),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const refresh=useCallback(async()=>{try{setPolicy(await rpc<Policy>('admin_release_status'));}catch(e){setNotice(friendly(e));}},[]);
 useEffect(()=>{void refresh();},[refresh]);
 return <section className="panel" data-release-control><h2>Beta gratuito e lançamento comercial</h2>
  {policy?<><p><strong>{policy.mode==='beta'?'BETA GRATUITO':'VERSÃO COMERCIAL'}</strong></p><p>Somente a conta gestora pode alterar este modo, com verificação em duas etapas. Fazendas, equipe, aparelhos e lançamentos são preservados.</p>
   {policy.mode==='beta'?<><p>Novas cobranças bloqueadas. Encerramentos de contratos ou links ainda em conferência: {policy.pending_stops}.</p><p>Ao encerrar o beta, os usuários verão o aviso para acessar Planos e licenças e pagar. Cortesias, testes válidos e cobertura já paga permanecem válidos. Nenhuma assinatura será retomada automaticamente.</p></>:<p>Novos titulares podem marcar o teste gratuito de 15 dias ao criar a primeira fazenda. Pix paga cada período; cartão pode ter renovação automática contratada.</p>}
   <button disabled={busy||(policy.mode==='beta'&&policy.pending_stops>0)} onClick={async()=>{const next=policy.mode==='beta'?'commercial':'beta';if(!window.confirm(next==='commercial'?'Encerrar o beta e solicitar contratação aos titulares? O aviso será exibido no aplicativo. Nenhuma cobrança será feita sem contratação.':'Ativar beta gratuito e interromper renovações e links pendentes? Pagamentos já realizados serão preservados.'))return;setBusy(true);setNotice('');try{await rpc('admin_set_release_mode',{p_mode:next,p_version:policy.version,p_request:crypto.randomUUID()});await refresh();setNotice('Modo atualizado. A mudança aparecerá nos aplicativos conectados. Aparelhos offline revalidam quando reconectarem.');}catch(e){const text=String((e as {message?:string}).message??e);setNotice(/BILLING_PROCESSOR_BUSY/.test(text)?'Há uma conferência financeira em andamento. Aguarde alguns instantes e atualize antes de tentar.':/BILLING_STOP_REQUIRES_REVIEW/.test(text)?'A interrupção dos contratos ou links ainda precisa de conferência. Não encerre o beta antes de concluir.':/RELEASE_VERSION_CHANGED/.test(text)?'O modo foi alterado em outra sessão. Atualize para conferir.':friendly(e));}finally{setBusy(false);}}}>{policy.mode==='beta'?'Encerrar beta e liberar contratação':'Ativar beta gratuito'}</button>
   <button disabled={busy} onClick={()=>void refresh()}>Atualizar modo</button></>:<p>Consultando configuração no servidor…</p>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
