import {readFileSync,writeFileSync} from 'node:fs';

if(!process.argv.includes('--read-only'))throw Error('READ_ONLY_FLAG_REQUIRED');
const source=readFileSync('checks.local/licensing-local/asaas-production.env.local','utf8');
const entries=source.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim()&&!line.trim().startsWith('#')).map(line=>{const at=line.indexOf('=');if(at<1)throw Error('INVALID_ENV_FILE');let value=line.slice(at+1).trim();if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);return[line.slice(0,at).trim(),value];});
if(new Set(entries.map(([name])=>name)).size!==entries.length)throw Error('DUPLICATE_ENV_SETTING');
const env=Object.fromEntries(entries),key=env.AGRIGEST_LICENSE_ASAAS_API_KEY;
if(!key||/\s/.test(key))throw Error('KEY_MISSING_OR_INVALID_FORMAT');
if(key.startsWith('$aact_hmlg_'))throw Error('SANDBOX_KEY_IN_PRODUCTION_FILE');
if(env.AGRIGEST_LICENSE_ASAAS_ENV!=='production'||env.AGRIGEST_LICENSE_ASAAS_ENABLE_PRODUCTION!=='false')throw Error('EXPECTED_PRODUCTION_DISABLED_CONFIGURATION');
const report={at:new Date().toISOString(),environment:'production',readOnly:true,chargesCreated:0};
try{
 const response=await fetch('https://api.asaas.com/v3/myAccount/status/',{method:'GET',headers:{access_token:key,'User-Agent':'AgriGest-Licensing/1.0'},redirect:'error',signal:AbortSignal.timeout(20000)});
 report.httpStatus=response.status;report.keyAccepted=response.ok;
 const body=await response.json().catch(()=>null);
 if(response.ok){
  const allowed=new Set(['APPROVED','PENDING','AWAITING_APPROVAL','REJECTED','EXPIRED']);
  report.registration=Object.fromEntries(['general','commercialInfo','bankAccountInfo','documentation'].map(field=>[field,allowed.has(body?.[field])?body[field]:'UNKNOWN']));
 }
}catch{report.keyAccepted=false;report.connectionFailed=true;}
writeFileSync('checks.local/licensing-local/asaas-production-validation.local.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
if(!report.keyAccepted)process.exitCode=1;
