import {useEffect,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import type {Product} from '../../types';
import {useAppContext} from '../../context/AppContext';
import {useSubmitGuard} from '../../hooks/useSubmitGuard';
import {useNetworkStatus} from '../../hooks/useNetworkStatus';
import {defaultSeedCrops,isSeedCategory} from '../../utils/seasonPlanting';
import {inventoryNameKey} from '../../lib/totalInventory';
import Input from '../ui/Input';import Select from '../ui/Select';import Button from '../ui/Button';import LotManager from './LotManager';
export interface PendingLot{tempId:string;lotNumber:string;quantity:string;expirationDate:string;}
interface Props{initialData?:Partial<Product>;isEditing?:boolean;isSubmitting?:boolean;
 onSubmit:(data:Omit<Product,'id'|'createdAt'|'updatedAt'>,lots?:PendingLot[],quantity?:number,mergeProductId?:string)=>void;}
const number=(value:string)=>Number(value.replace(',','.'));
export default function ProductForm({initialData={},isEditing=false,isSubmitting=false,onSubmit}:Props){
 const navigate=useNavigate(),{products,allProducts,seedCrops}=useAppContext(),{isOnline}=useNetworkStatus(),{saving,runSubmit}=useSubmitGuard();
 const revision=useRef(initialData.updatedAt);
 const [form,setForm]=useState({name:initialData.name??'',category:initialData.category??'',crop:initialData.crop??'',unit:initialData.unit??'',price:String(initialData.price??''),minStockLevel:String(initialData.minStockLevel??0),supplier:initialData.supplier??'',description:initialData.description??'',quantity:'0'});
 const [lots,setLots]=useState<PendingLot[]>([]),[errors,setErrors]=useState<Record<string,string>>({}),[selectedDuplicate,setSelectedDuplicate]=useState('');
 const [newCategory,setNewCategory]=useState(''),[showCategory,setShowCategory]=useState(false),[newCrop,setNewCrop]=useState(''),[showCrop,setShowCrop]=useState(false);
 const matches=isEditing?[]:(allProducts??products).filter(p=>inventoryNameKey(p.name)===inventoryNameKey(form.name));
 const mergeProduct=matches.length===1?matches[0]:matches.find(p=>p.id===selectedDuplicate);
 useEffect(()=>{if(mergeProduct)setForm(f=>({...f,category:mergeProduct.category,crop:mergeProduct.crop??'',unit:mergeProduct.unit,price:String(mergeProduct.price),minStockLevel:String(mergeProduct.minStockLevel),supplier:mergeProduct.supplier??'',description:mergeProduct.description??''}));},[mergeProduct?.id]);
 const set=(name:string,value:string)=>{setForm(f=>({...f,[name]:value}));setErrors(e=>({...e,[name]:''}));};
 const categories=[...new Set(['seed',...products.map(p=>p.category),form.category].filter(Boolean))].sort();
 const crops=[...new Set([...defaultSeedCrops,...seedCrops,form.crop].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const submit=async(e:React.FormEvent)=>{e.preventDefault();const problems:Record<string,string>={};
  if(!form.name.trim())problems.name='Informe o nome do produto.';
  if(matches.length&&!mergeProduct)problems.name='Escolha o produto existente que receberá a quantidade.';
  if(!form.category.trim())problems.category='Informe a categoria.';
  if(!form.unit.trim())problems.unit='Informe a unidade.';
  if(!mergeProduct&&(!Number.isFinite(number(form.price))||number(form.price)<=0))problems.price='Informe um preço maior que zero.';
  if(!Number.isFinite(number(form.minStockLevel))||number(form.minStockLevel)<0)problems.minStockLevel='Informe um nível mínimo válido.';
  if(!isEditing&&(!form.quantity.trim()||!Number.isFinite(number(form.quantity))||number(form.quantity)<0||(mergeProduct&&number(form.quantity)<=0)))problems.quantity=mergeProduct?'Informe a quantidade que deseja adicionar.':'Informe uma quantidade válida, igual ou maior que zero.';
  if(!mergeProduct&&lots.some(l=>!l.lotNumber.trim()))problems.lots='Informe o nome de cada lote ou remova o registro opcional.';
  if(!mergeProduct&&new Set(lots.map(l=>l.lotNumber.trim().toLowerCase())).size!==lots.length)problems.lots='Há números de lote repetidos.';
  setErrors(problems);if(Object.keys(problems).length)return;
  await runSubmit(()=>onSubmit({...{updatedAt:revision.current},...form,quantityInStock:initialData.quantityInStock??0,price:number(form.price),minStockLevel:number(form.minStockLevel),category:form.category as Product['category'],crop:isSeedCategory(form.category)?form.crop:undefined},isEditing?undefined:lots,isEditing?undefined:number(form.quantity),mergeProduct?.id));
 };
 return <form className="space-y-6" onSubmit={submit}>
  <Input name="name" label="Nome do produto" value={form.name} onChange={e=>set('name',e.target.value)} error={errors.name} required/>
  {matches.length>0&&<div role="status" className="rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm space-y-2"><strong>Este produto já está cadastrado.</strong>
   {matches.length>1&&<Select label="Adicionar quantidade ao produto" value={selectedDuplicate} onChange={e=>setSelectedDuplicate(e.target.value)} options={[{value:'',label:'Escolha o produto existente'},...matches.map(p=>({value:p.id,label:p.name+' · '+p.unit+' · saldo '+p.quantityInStock+(p.archivedAt?' · arquivado':'')}))]}/>}
   {mergeProduct&&<p>A quantidade será adicionada a <strong>{mergeProduct.name}</strong>, em {mergeProduct.unit}. Os dados e o histórico serão mantidos.{mergeProduct.archivedAt?' Ele voltará a aparecer no estoque.':''}</p>}
  </div>}
  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
   <div><Select label="Categoria" value={form.category} onChange={e=>set('category',e.target.value)} disabled={!!mergeProduct} error={errors.category} options={[{value:'',label:'Selecione'},...categories.map(c=>({value:c,label:isSeedCategory(c)?'Semente':c}))]}/>
    {!mergeProduct&&<button type="button" className="text-sm text-brand-700 underline" onClick={()=>setShowCategory(!showCategory)}>Adicionar categoria</button>}
    {showCategory&&<div className="flex gap-2 mt-2"><Input label="Nova categoria" value={newCategory} onChange={e=>setNewCategory(e.target.value)}/><Button type="button" onClick={()=>{if(newCategory.trim()){set('category',newCategory.trim());setShowCategory(false);setNewCategory('');}}}>Adicionar</Button></div>}
   </div>
   <Input name="unit" label="Unidade" value={form.unit} onChange={e=>set('unit',e.target.value)} disabled={!!mergeProduct} error={errors.unit} placeholder="L, kg, saco, unidade…" required/>
   {isSeedCategory(form.category)&&<div><Select label="Cultura da semente" value={form.crop} onChange={e=>set('crop',e.target.value)} disabled={!!mergeProduct} options={[{value:'',label:'Selecione, se desejar'},...crops.map(c=>({value:c,label:c}))]}/>
    {!mergeProduct&&<button type="button" className="text-sm text-brand-700 underline" onClick={()=>setShowCrop(!showCrop)}>Adicionar cultura</button>}
    {showCrop&&<div className="flex gap-2 mt-2"><Input label="Nova cultura" value={newCrop} onChange={e=>setNewCrop(e.target.value)}/><Button type="button" onClick={()=>{if(newCrop.trim()){set('crop',newCrop.trim().toLocaleUpperCase('pt-BR'));setShowCrop(false);setNewCrop('');}}}>Adicionar</Button></div>}
   </div>}
   <Input name="price" label="Preço por unidade (R$)" inputMode="decimal" value={form.price} onChange={e=>set('price',e.target.value)} disabled={!!mergeProduct} error={errors.price} required/>
   <Input name="minStockLevel" label="Estoque mínimo" inputMode="decimal" value={form.minStockLevel} onChange={e=>set('minStockLevel',e.target.value)} disabled={!!mergeProduct} error={errors.minStockLevel}/>
   <Input name="supplier" label="Fornecedor (opcional)" value={form.supplier} onChange={e=>set('supplier',e.target.value)} disabled={!!mergeProduct}/>
  </div>
  {!mergeProduct&&<Input name="description" label="Descrição (opcional)" value={form.description} onChange={e=>set('description',e.target.value)}/>}
  {!isEditing&&<Input name="quantity" label={mergeProduct?'Quantidade a adicionar ao estoque':'Quantidade total em estoque'} inputMode="decimal" value={form.quantity} onChange={e=>set('quantity',e.target.value)} error={errors.quantity} helperText={form.unit?'Quantidade em '+form.unit:undefined} required/>}
  {isEditing&&initialData.id?<LotManager productId={initialData.id}/>:!mergeProduct&&<section className="border-t pt-5 space-y-3"><h3 className="font-semibold">Lotes e validades (opcional)</h3><p className="text-sm text-gray-600">Servem apenas para acompanhar a validade. Não dividem nem alteram a quantidade total em estoque.</p>
   {lots.map(l=><div key={l.tempId} className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded-lg border p-3"><Input label="Número ou nome do lote" value={l.lotNumber} onChange={e=>setLots(ls=>ls.map(a=>a.tempId===l.tempId?{...a,lotNumber:e.target.value}:a))}/><Input label="Data de validade (opcional)" type="date" value={l.expirationDate} onChange={e=>setLots(ls=>ls.map(a=>a.tempId===l.tempId?{...a,expirationDate:e.target.value}:a))}/><Button type="button" variant="outline" onClick={()=>setLots(ls=>ls.filter(a=>a.tempId!==l.tempId))}>Remover validade</Button></div>)}
   {errors.lots&&<p role="alert" className="text-red-700">{errors.lots}</p>}
   <Button type="button" variant="secondary" onClick={()=>setLots(ls=>[...ls,{tempId:crypto.randomUUID(),lotNumber:'',expirationDate:'',quantity:'0'}])}>Adicionar lote e validade</Button>
  </section>}
  <div className="flex justify-end gap-3"><Button type="button" variant="outline" onClick={()=>navigate('/inventory')}>Cancelar</Button><Button type="submit" disabled={!isOnline||saving||isSubmitting}>{mergeProduct?'Adicionar quantidade ao produto existente':isEditing?'Salvar alterações':'Cadastrar produto'}</Button></div>
 </form>;
}
