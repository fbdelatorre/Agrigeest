import {useEffect,useRef,useState} from 'react';import {Link,useNavigate} from 'react-router-dom';
import {useAuth} from '../hooks/useAuth';import {pilotRequestInstitution} from '../lib/supabase';import {readUserFieldQueue,type QueueEntry} from '../lib/fieldQueue';
import {readOfflineValue} from '../hooks/useOfflineStorage';
import {supabase} from '../lib/supabase';
import {transitionInventory} from '../features/licensing/transitionInventory.mjs';
import {resendFieldEntry} from '../lib/resendFieldEntry';
import {licensedApplication} from '../lib/supabase';
import {profileCacheKey} from '../features/licensing/clientConfiguration';
import {licensingRuntime} from '../features/licensing/clientRuntime';
function names(entry:QueueEntry){const profile=readOfflineValue<{institution?:string}|null>(profileCacheKey(entry.userId,entry.record.institution_id,licensingRuntime.commercial?licensingRuntime.api:undefined),null),areas=readOfflineValue<{id:string;name:string}[]>('agrigest:v2:'+entry.scope+':areas',[]);return {farm:typeof profile?.institution==='string'?profile.institution:'Fazenda de origem',area:(Array.isArray(areas)?areas:[]).find(a=>a.id===entry.record.area_id)?.name??'Talhão de origem'};}
function details(entry:QueueEntry){return entry.kind==='rainfall'?entry.record.observed_on+' · '+entry.record.millimeters+' mm':entry.kind==='report'?entry.record.observed_on+' · '+entry.record.phenological_stage+' · '+entry.record.report.slice(0,280):entry.kind==='recommendation'?entry.record.instructions.slice(0,280):entry.record.lab_code;}
export default function PendingFieldRecords(){
 const {session,loading}=useAuth(),[entries,setEntries]=useState<QueueEntry[]>([]),[rowsOwner,setRowsOwner]=useState(''),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false),[exportMessage,setExportMessage]=useState('');
 const navigate=useNavigate(),sending=useRef(false),[sendingId,setSendingId]=useState(''),[feedback,setFeedback]=useState<{user:string;id:string;text:string;relogin:boolean}>();
 const resend=async(entry:QueueEntry)=>{
  if(!session||sending.current)return;
  const user=session.user.id;sending.current=true;setSendingId(entry.id);setFeedback(undefined);
  let text='',relogin=false;
  try{
   const result=await resendFieldEntry(entry,user);
   text=result==='sent'?'Lançamento enviado e confirmado pelo servidor.':result==='authorization'?'O servidor ainda não liberou o envio. Peça ao proprietário para conferir seu vínculo, a licença e a aprovação deste aparelho em Membros e licença.':result==='parent'?'Envie primeiro o monitoramento vinculado, que também está nesta lista. Depois reenvie esta recomendação.':result==='blocked'?'O servidor recusou os dados. Abra Monitoramento ou Pluviometria na fazenda de origem para revisar o registro; ele continua salvo aqui.':'A consulta não foi concluída. O registro continua salvo; tente reenviar quando a conexão estiver estável.';
   const rows=await readUserFieldQueue(user,pilotRequestInstitution),current=await supabase.auth.getSession();
   if(current.data.session?.user.id===user){setEntries(rows);setRowsOwner(user);}
  }catch(error){
   const code=error instanceof Error?error.message:'';
   relogin=code==='SESSION_REQUIRED';
   text=code==='SESSION_REQUIRED'?'Sua sessão venceu. Entre novamente na mesma conta e volte aqui para reenviar. O lançamento continua salvo neste aparelho.':code==='ORIGIN_REQUIRED'?'Selecione a fazenda de origem em Escolher fazenda e volte a esta página para reenviar.':code==='CONNECTION_REQUIRED'?'Conecte-se à internet para reenviar. O lançamento continua salvo.':'Não foi possível concluir o envio agora. O lançamento continua salvo; confira o acesso e tente novamente.';
  }finally{setFeedback({user,id:entry.id,text,relogin});setSendingId('');sending.current=false;}
 };
 const exportPending=async()=>{if(!session)return;setExportMessage('');try{const user=session.user.id,rows=await readUserFieldQueue(user,pilotRequestInstitution),current=await supabase.auth.getSession();if(current.data.session?.user.id!==user)throw Error('A conta mudou. Entre novamente na conta que criou os registros.');const inventory=transitionInventory(user,rows),url=URL.createObjectURL(new Blob([JSON.stringify(inventory,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='agrigest-pendencias-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setExportMessage('Cópia exportada. Os registros continuam neste aparelho e ainda não estão confirmados no servidor.');}catch(error){setExportMessage(error instanceof Error?error.message:'Não foi possível exportar. Preserve os dados do aplicativo.');}};
 useEffect(()=>{if(!session){setEntries([]);return;}let live=true;const refresh=async()=>{setBusy(true);try{const rows=await readUserFieldQueue(session.user.id,pilotRequestInstitution);if(live){setEntries(rows);setRowsOwner(session.user.id);setFailed(false);}}catch{if(live)setFailed(true);}finally{if(live)setBusy(false);}};void refresh();const timer=setInterval(()=>void refresh(),5000);return()=>{live=false;clearInterval(timer);};},[session?.user.id]);
 return <main className="min-h-screen bg-gray-50 px-4 py-8"><section className="mx-auto max-w-3xl space-y-4" data-own-pending>
  <h1 className="text-2xl font-semibold">Meus lançamentos não enviados</h1><p className="rounded-lg border border-amber-300 bg-amber-50 p-3">Estes registros estão salvos somente neste aparelho e ainda não têm confirmação de envio ao servidor. Aparecem apenas os registros criados pela conta conectada. Não apague os dados do aplicativo.</p>
  {loading?<p>Verificando sua conta…</p>:!session?<p>Entre na conta que criou os registros. <Link className="underline" to="/login">Entrar</Link></p>:<><p className="break-all">Conta: {session.user.email}</p>{failed?<p role="alert">Não foi possível ler as pendências locais. Preserve os dados deste aparelho.</p>:<p role="status">{rowsOwner===session.user.id?entries.length:0} registro(s) não enviado(s). {busy?'Atualizando…':''}</p>}
   {feedback?.user===session.user.id&&<div role="status" className="rounded-lg border bg-gray-50 p-4"><p>{feedback.text}</p>{feedback.relogin&&<button className="mt-3 rounded-lg bg-green-800 text-white px-4 py-3" onClick={async()=>{await supabase.auth.signOut({scope:'local'});navigate('/login',{replace:true});}}>Entrar novamente sem apagar pendências</button>}</div>}
   {(rowsOwner===session.user.id?entries:[]).map(entry=><article key={entry.scope+entry.id} className="rounded-xl border-2 border-red-200 bg-white p-4 space-y-3" data-unsent-id={entry.id}>
    <strong className="text-red-800">NÃO ENVIADO</strong><h2 className="font-semibold">{entry.kind==='report'?'Monitoramento':entry.kind==='recommendation'?'Recomendação':entry.kind==='rainfall'?'Pluviometria':'Amostra de solo'}</h2><p className="break-words text-sm">Fazenda: {names(entry).farm} · Talhão: {names(entry).area}</p><p className="break-words text-sm">{details(entry)}</p><p>Salvo no aparelho em {new Date(entry.createdAt).toLocaleString('pt-BR')}.</p>
    <p>{entry.reason==='duplicate-rainfall'?'Já existe uma chuva para este talhão e data. Confira os registros antes de reenviar.':entry.reason==='duplicate-sample'?'Já existe uma amostra com este código. Confira a coleta antes de reenviar.':entry.holdReason==='parent'?'Esta recomendação aguarda o envio do monitoramento vinculado.':'A tentativa anterior não foi concluída. O botão abaixo confere suas permissões atuais antes de reenviar.'}</p>
    {licensedApplication&&entry.record.institution_id!==pilotRequestInstitution?<Link className="inline-block rounded-lg border px-4 py-3 font-semibold" to="/farms">Escolher fazenda de origem</Link>:<button className="w-full sm:w-auto rounded-lg bg-green-800 px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={!!sendingId} onClick={()=>void resend(entry)}>{sendingId===entry.id?'Verificando acesso e enviando…':'Verificar acesso e reenviar'}</button>}
    <p className="text-sm text-gray-600">A confirmação aparece aqui quando o servidor receber. O envio mantém a fazenda, a data e o identificador originais para evitar duplicação.</p>
   </article>)}
  </>}
  {session&&<button className="rounded-lg border px-4 py-2" disabled={busy||failed||rowsOwner!==session.user.id} onClick={()=>void exportPending()}>Exportar cópia das minhas pendências</button>}{exportMessage&&<p role="status">{exportMessage}</p>}
  <nav className="flex flex-wrap gap-4"><Link className="underline" to="/farms">Escolher fazenda para sincronizar</Link><Link className="underline" to="/monitoring">Monitoramento</Link><Link className="underline" to="/rainfall">Pluviometria</Link><Link className="underline" to="/pilot-plans">Plano e licenças</Link></nav>
 </section></main>;
}
