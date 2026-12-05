import type {Product,ProductUsage} from '../types';

// Lots may have split one historical application into several persisted lines.
// Only the display is grouped; quantities, price snapshots and records stay intact.
export function operationProductSummary(items:ProductUsage[],getProduct:(id:string)=>Product|undefined,hectares:number,unknownName='Produto removido'){
 const groups=new Map<string,{name:string;unit:string;quantity:number}>();
 for(const item of items){
  const product=getProduct(item.productId),unit=item.unitSnapshot||product?.unit||'';
  const key=JSON.stringify([item.productId,unit.trim().toLowerCase()]);
  const group=groups.get(key);
  if(group)group.quantity+=item.quantity;
  else groups.set(key,{name:item.productNameSnapshot||product?.name||unknownName,unit,quantity:item.quantity});
 }
 return [...groups.values()].map(group=>({...group,dosePerHa:Number.isFinite(hectares)&&hectares>0&&Number.isFinite(group.quantity)?group.quantity/hectares:null}));
}
