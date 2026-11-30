// Diagnóstico apenas: não habilita produção, não lê chaves e não executa SQL.
import {readFile,writeFile} from 'node:fs/promises';import {join,resolve,sep} from 'node:path';
if(process.argv[2]!=='--check-only')throw Error('Use --check-only.');
const context=JSON.parse(await readFile('checks.local/licensing-local/latest-production-migration-rehearsal.local.json','utf8'));
if(!context.completed||!resolve(context.folder).startsWith(resolve('checks.local/production-backup-2026-11-26')+sep))throw Error('Ensaio verificado obrigatório.');
const snapshot=JSON.parse(await readFile(join(context.folder,'migrated-snapshot.private.json'),'utf8')),offline=JSON.parse(await readFile(join(context.folder,'offline-backend-result.json'),'utf8'));
const functions=snapshot.security.functions.filter(f=>/^licensing(?:_private)?\./.test(f.name));
const localOnly=functions.filter(f=>/LOCAL_PILOT_REQUIRED|LOCAL_PILOT_DATABASE_REQUIRED|TEAM_SANDBOX_ONLY|DEVICE_STAGE_SANDBOX_ONLY|PILOT_COMPLIMENTARY_ONLY/.test(f.definition)).map(f=>({name:f.name,arguments:f.arguments}));
const environmentReview=functions.filter(f=>/\btest_mode\b/.test(f.definition)).map(f=>({name:f.name,arguments:f.arguments}));
const audience=snapshot.security.functions.find(f=>f.name==='licensing.operational_offline_authorization')?.definition.includes("'agrigest-local-pilot-offline'")===true;
const result={at:new Date().toISOString(),advisoryOnly:true,productionReady:false,offlineRPCIntegrationVerified:offline.passed===true,localOnlyFunctions:localOnly,environmentReview,offlineAudienceStillLocal:audience,blockers:['commercial-sql-environment-profile','hosted-database-migration-validation','production-signing-key-and-pinned-client-configuration','asaas-production-webhook-and-pricing-validation','client-upgrade-and-operational-rollback'],productionTouched:false};
await writeFile(join(context.folder,'backend-publication-readiness.json'),JSON.stringify(result,null,2));
console.log('Diagnóstico concluído: '+localOnly.length+' rotinas ainda têm restrições explícitas de piloto; '+environmentReview.length+' precisam de revisão de ambiente. Emissão offline com RPC real: '+(result.offlineRPCIntegrationVerified?'aprovada':'pendente')+'. Publicação comercial permanece bloqueada.');
