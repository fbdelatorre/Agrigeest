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
export const labUnitGroup=(row:{parameter:string;unit:string;method:string;material:string;source?:string;original_parameter?:string})=>JSON.stringify([row.source?.split(': linha ')[0]??'',row.original_parameter??row.parameter,row.parameter,row.unit,row.method,row.material]);
export function dimensionlessLabParameter(parameter:string){
 const key=parameter.normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/^relacao\s*:?\s*/i,'').replace(/\s/g,'');
 return /^ph$/i.test(key)||/^(?:Ca|Mg|K|Na|Al|H\+Al|T|CTC)\/(?:Ca|Mg|K|Na|Al|H\+Al|T|CTC)$/i.test(key);
}
export const labMatchKey=(row:{reported_code:string;source:string;sample_description?:string;sample_depth?:string;sample_area?:string;material?:string})=>JSON.stringify([row.source.split(': linha ')[0],labCodeKey(row.reported_code),row.sample_description??'',row.sample_depth??'',row.sample_area??'',row.material??'']);
export function labDepthMismatch(depth:string|undefined,sample:Pick<Sample,'depth_from_cm'|'depth_to_cm'>){
 const values=depth?.match(/^\s*(\d+(?:[.,]\d+)?)\s*[-–a]\s*(\d+(?:[.,]\d+)?)\s*cm\s*$/i);
 return !!values&&sample.depth_from_cm!=null&&sample.depth_to_cm!=null&&(Number(values[1].replace(',','.'))!==sample.depth_from_cm||Number(values[2].replace(',','.'))!==sample.depth_to_cm);
}
