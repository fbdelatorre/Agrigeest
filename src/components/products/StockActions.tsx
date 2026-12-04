import {useRef,useState} from 'react';import type {Product} from '../../types';
import {useAppContext} from '../../context/AppContext';import {useNetworkStatus} from '../../hooks/useNetworkStatus';
import Input from '../ui/Input';import Button from '../ui/Button';
interface Props{product:Product;mode:'stock-in'|'adjust';onClose:()=>void;untrackedOnly?:boolean;}
export default function StockActions({product,mode,onClose}:Props){
 const {addInventoryStock,adjustInventoryStock,stockControl}=useAppContext(),{isOnline}=useNetworkStatus();
 const [quantity,setQuantity]=useState(''),[reason,setReason]=useState(''),[notes,setNotes]=useState(''),[unitCost,setUnitCost]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const guard=useRef(false),key=useRef(crypto.randomUUID()),original=useRef(product.quantityInStock),previousPayload=useRef('');const adjust=mode==='adjust';
 const submit=async()=>{if(guard.current||!isOnline)return;const value=Number(quantity.replace(',','.')),cost=unitCost.trim()?Number(unitCost.replace(',','.')):null;
  if(!quantity.trim()||!Number.isFinite(value)||(adjust?(stockControl&&value<0):value<=0)){setError(adjust?'Informe um saldo válido.':'Informe uma quantidade maior que zero.');return;}
  if(cost!==null&&(!Number.isFinite(cost)||cost<0)){setError('Informe um custo válido.');return;}
  if(adjust&&!reason.trim()){setError('Informe o motivo do ajuste.');return;}
  const payload=JSON.stringify([value,reason.trim(),notes.trim(),cost]);if(previousPayload.current&&previousPayload.current!==payload)key.current=crypto.randomUUID();previousPayload.current=payload;
  guard.current=true;setBusy(true);setError('');try{
   if(adjust)await adjustInventoryStock(product.id,value,reason.trim(),key.current,null,notes.trim()||null,original.current);
   else await addInventoryStock(product.id,value,key.current,null,reason.trim()||null,notes.trim()||null,cost);
   onClose();
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível confirmar o lançamento.');}finally{guard.current=false;setBusy(false);}
 };
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label={adjust?'Ajustar estoque':'Adicionar estoque'}>
  <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl space-y-4"><h2 className="text-xl font-semibold">{adjust?'Ajustar saldo total':'Adicionar quantidade'}</h2><p><strong>{product.name}</strong><br/>Saldo atual: {product.quantityInStock.toLocaleString('pt-BR')} {product.unit}</p>
   <Input label={adjust?'Novo saldo total':'Quantidade a adicionar'} inputMode="decimal" value={quantity} onChange={e=>setQuantity(e.target.value)}/><Input label={adjust?'Motivo do ajuste':'Motivo (opcional)'} value={reason} onChange={e=>setReason(e.target.value)}/><Input label="Notas (opcional)" value={notes} onChange={e=>setNotes(e.target.value)}/>
   {!adjust&&<Input label="Custo unitário (opcional)" inputMode="decimal" value={unitCost} onChange={e=>setUnitCost(e.target.value)}/>}
   {error&&<p role="alert" className="text-red-700">{error}</p>}
   <div className="flex justify-end gap-3"><Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button><Button type="button" disabled={busy||!isOnline} onClick={()=>void submit()}>{adjust?'Aplicar ajuste':'Adicionar estoque'}</Button></div>
  </div>
 </div>;
}
