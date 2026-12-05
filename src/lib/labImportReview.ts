import type {Sample} from './precisionTypes';
export const labCodeKey=(value:string)=>value.trim().toUpperCase();

// Laboratories may reuse a reference across fields, seasons or laboratories.
// Only a unique registered sample can be selected automatically.
export function labSampleIndex(samples:Sample[]){
 const candidates=new Map<string,Map<string,Sample>>();
 for(const sample of samples)for(const raw of[sample.code,sample.lab_code??'']){
  const key=labCodeKey(raw);if(!key)continue;
  const matching=candidates.get(key)??new Map<string,Sample>();matching.set(sample.id,sample);candidates.set(key,matching);
 }
 const unique=new Map<string,Sample>(),ambiguous=new Set<string>();
 for(const[key,matching]of candidates){if(matching.size===1)unique.set(key,[...matching.values()][0]);else ambiguous.add(key);}
 return{unique,ambiguous};
}
export const labUnitGroup=(row:{parameter:string;unit:string;method:string;material:string})=>JSON.stringify([row.parameter,row.unit,row.method,row.material]);
export const dimensionlessLabParameter=(parameter:string)=>parameter.trim().toLowerCase()==='ph';
