import type {Product,ProductUsage} from '../types';

// Lots may have split one historical application into several persisted lines.
// Only the display is grouped; quantities, price snapshots and records stay intact.
export function operationProductSummary(items:ProductUsage[],getProduct:(id:string)=>Product|undefined,hectaresPerAreaUnit=1,unknownName='Produto removido'){
 const groups=new Map<string,{name:string;unit:string;quantity:number;dose:number|null}>();
 for(const item of items){
  const product=getProduct(item.productId),unit=item.unitSnapshot||product?.unit||'';
  const dose=typeof item.dose==='number'&&Number.isFinite(item.dose)&&item.dose>=0?item.dose:null;
  const key=JSON.stringify([item.productId,unit.trim().toLowerCase(),dose]);
  const group=groups.get(key);
  if(group)group.quantity+=item.quantity;
  else groups.set(key,{name:item.productNameSnapshot||product?.name||unknownName,unit,quantity:item.quantity,dose});
 }
 // Stored rates repeat across historical lot splits; never add or infer them
 // from today's totals. Distinct recorded rates remain separate display lines.
 return [...groups.values()].map(({dose,...group})=>({...group,dosePerHa:dose!==null&&Number.isFinite(hectaresPerAreaUnit)&&hectaresPerAreaUnit>0?dose/hectaresPerAreaUnit:null}));
}
