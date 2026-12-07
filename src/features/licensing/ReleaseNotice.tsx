import {Link} from 'react-router-dom';
import type {SupabaseClient} from '@supabase/supabase-js';
import {supabase,licensedApplication} from '../../lib/supabase';
import {useAuth} from '../../hooks/useAuth';
import {useReleaseStatus} from './ReleasePolicy';
export function ReleaseNotice(){
 const {session}=useAuth(),{status}=useReleaseStatus(supabase as unknown as SupabaseClient,licensedApplication&&!!session);
 if(!status||status.mode==='commercial'&&!status.commercial_started_at)return null;
 return <aside role="status" className="rounded-xl border border-brand-200 bg-brand-50 p-4 text-brand-900" data-release-notice>
  {status.mode==='beta'?<><strong>Versão beta · uso gratuito</strong><p>Estamos em testes com usuários reais. Novas contratações e cobranças estão desativadas durante o beta. O encerramento será informado aqui.</p></>:<><strong>O período beta terminou · versão comercial</strong><p>O titular deve acessar <Link className="underline font-semibold" to="/pilot-plans">Planos e licenças</Link> para conferir o plano e realizar o pagamento. Cortesias, testes ainda válidos e períodos já pagos são respeitados. Não há nova contratação automática.</p></>}
 </aside>;
}
