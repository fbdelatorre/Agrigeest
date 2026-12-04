import {useState} from 'react';import {useAppContext} from '../../context/AppContext';import {usePilotAccess} from '../../features/licensing/OperationalPilotGate';
export default function StockPreferences(){
 const {stockControl,setStockControl,isOnline,profile}=useAppContext(),access=usePilotAccess();
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const allowed=access?access.permissions.inventory?.write:profile?.isAdmin;
 return <section className="rounded-xl border bg-white p-6 space-y-3"><h2 className="text-lg font-semibold">Controle de estoque da fazenda</h2>
  <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5" checked={stockControl} disabled={!allowed||!isOnline||busy} onChange={async e=>{const enabled=e.target.checked;setBusy(true);setError('');try{await setStockControl(enabled);}catch(err){setError(err instanceof Error?err.message:'Não foi possível salvar.');}finally{setBusy(false);}}}/><span><strong>Controlar saldo e avisar sobre estoque baixo</strong><span className="block text-sm text-gray-600">Ativado: operações não podem consumir mais que o saldo disponível. Desativado: o saldo pode ficar negativo e os avisos de estoque baixo são ocultados. Os alertas de validade continuam ativos.</span></span></label>
  <p className="text-sm text-gray-500">Esta escolha vale para a fazenda e seus usuários. Os lançamentos e saldos existentes são mantidos.</p>{error&&<p role="alert" className="text-red-700">{error}</p>}
 </section>;
}
