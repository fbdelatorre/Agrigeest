import {useState,useSyncExternalStore} from 'react';
import {applicationUpdateAvailable,subscribeApplicationUpdate,refreshEntireApplication} from '../../pwaUpdates';
export default function ApplicationUpdateNotice() {
  const available = useSyncExternalStore(subscribeApplicationUpdate, applicationUpdateAvailable, () => false);
  const [dismissed,setDismissed] = useState(false);
  if (!available || dismissed) return null;
  return <aside role="status" className="fixed bottom-4 left-4 right-4 z-[100] flex flex-wrap items-center justify-center gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900 shadow-lg">
    <p>Uma nova versão está pronta para todas as páginas. Salve o formulário aberto antes de atualizar.</p>
    <button type="button" className="rounded-lg bg-brand-700 px-4 py-2 font-semibold text-white" onClick={refreshEntireApplication}>Atualizar todo o aplicativo</button>
    <button type="button" className="rounded-lg border border-brand-300 px-4 py-2" onClick={()=>setDismissed(true)}>Depois</button>
    <span>Os lançamentos já salvos e ainda não enviados serão preservados.</span>
  </aside>;
}
