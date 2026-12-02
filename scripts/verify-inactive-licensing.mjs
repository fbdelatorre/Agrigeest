// Post-installation checks: SELECT-only API or an explicit READ ONLY transaction.
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {backupFolder,quote} from './production-backup-tools.mjs';
assert.equal(process.argv[2],'--read-only');
const installation=JSON.parse(await readFile('checks.local/licensing-local/latest-inactive-installation.local.json','utf8'));assert.ok(installation.completed&&installation.disabled&&installation.unenforced);
const pointer=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(pointer.folder),manifest=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.match(manifest.sourceProject,/^[a-z]{20}$/);
const ownership=JSON.parse(await readFile('checks.local/licensing-local/operational-bridge-2026-11-24/ownership-confirmation.local.json','utf8'));assert.ok(ownership.confirmedByUser);
const folder=installation.folder;
async function query(sql,name,roleCheck=false){
 if(roleCheck)sql='BEGIN READ ONLY;'+sql+'COMMIT;';
 const file=join(folder,name+'.sql');await writeFile(file,sql);
 // The API's restricted read role cannot SET ROLE. Use the authorized database
 // administrator only inside READ ONLY for that check; all role changes are local.
 const r=spawnSync(resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe'),['db','query','--remote='+manifest.sourceProject,...(roleCheck?['--yes']:['--read-only']),'--file',file,'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:16*1024*1024});
 await writeFile(join(folder,name+'.output.private.json'),r.stdout??'');await writeFile(join(folder,name+'.errors.private.log'),r.stderr??'');
 assert.equal(r.status,0,'Conferência somente leitura incompleta: '+name);return JSON.parse(r.stdout).rows;
}
const institution=quote(ownership.institutionId),email=quote(ownership.ownerEmail);
const [control]=await query(`SELECT
 NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE environment IS NOT NULL OR project_ref IS NOT NULL OR operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS disabled,
 NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) AS unenforced,
 NOT EXISTS(SELECT 1 FROM licensing_private.publication_approvals WHERE hosted_backend_verified OR clients_verified OR mail_verified OR rollback_verified) AS approvals_unset,
 NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN('licensing','licensing_private') AND c.relkind IN('r','p') AND NOT c.relrowsecurity) AS licensing_rls,
 NOT has_schema_privilege('anon','licensing_private','USAGE') AND NOT has_schema_privilege('authenticated','licensing_private','USAGE') AS private_schema_closed,
 (SELECT count(*) FROM licensing.licenses WHERE status<>'pending' OR test_mode OR amount_minor<>0) AS unexpected_licenses,
 (SELECT count(*) FROM licensing.payments) AS payments,
 (SELECT count(*) FROM licensing_private.platform_admins) AS platform_admins,
 EXISTS(SELECT 1 FROM auth.users u JOIN public.user_profiles p ON p.id=u.id WHERE lower(u.email)=lower(${email}) AND p.institution_id=${institution}::uuid AND u.email_confirmed_at IS NOT NULL) AS owner_unchanged,
 NOT EXISTS(SELECT 1 FROM public.user_profiles p JOIN auth.users u ON u.id=p.id WHERE p.institution_id=${institution}::uuid AND lower(u.email)<>lower(${email}) AND p.is_admin IS DISTINCT FROM true) AS administrators_unchanged,
 (SELECT id FROM auth.users WHERE lower(email)=lower(${email})) AS owner_id,
 (SELECT id FROM public.seasons WHERE institution_id=${institution}::uuid ORDER BY id LIMIT 1) AS season,
 (SELECT count(*) FROM public.areas WHERE institution_id=${institution}::uuid) AS expected_areas,
 (SELECT count(*) FROM public.products WHERE institution_id=${institution}::uuid) AS expected_products;`,'post-install-controls');
for(const name of ['disabled','unenforced','approvals_unset','licensing_rls','private_schema_closed','owner_unchanged','administrators_unchanged'])assert.equal(control[name],true,'Revisar controle: '+name);
for(const name of ['unexpected_licenses','payments','platform_admins'])assert.equal(Number(control[name]),0,'Revisar registros novos: '+name);
assert.match(control.owner_id,/^[a-f0-9-]{36}$/i);assert.match(control.season,/^[a-f0-9-]{36}$/i);
const claims=JSON.stringify({sub:control.owner_id,role:'authenticated'});
const [legacy]=await query(`SELECT set_config('request.jwt.claims',${quote(claims)},true),set_config('request.jwt.claim.sub',${quote(control.owner_id)},true);
 SELECT set_config('role','authenticated',true);
 SELECT current_setting('transaction_read_only')='on' AS read_only, current_user='authenticated' AS authenticated_role, licensing.current_institution()=${institution}::uuid AS correct_farm,
 (SELECT count(*) FROM public.get_area_map_summary(${quote(control.season)}::uuid)) AS visible_map_areas,
 (SELECT count(*) FROM public.products) AS visible_products,
 NOT EXISTS(SELECT 1 FROM public.areas WHERE institution_id<>${institution}::uuid) AS other_farms_hidden;`,'post-install-legacy-rls',true);
assert.equal(legacy.read_only,true);assert.equal(legacy.authenticated_role,true);
assert.equal(legacy.correct_farm,true);assert.equal(legacy.other_farms_hidden,true);
assert.equal(Number(legacy.visible_map_areas),Number(control.expected_areas));assert.equal(Number(legacy.visible_products),Number(control.expected_products));
await writeFile(join(folder,'post-install-verification.json'),JSON.stringify({passed:true,readOnly:true,controlsDisabled:true,approvalsUnset:true,licensingRls:true,privateSchemaClosed:true,existingOwnerAndAdministratorsPreserved:true,noPayments:true,noPlatformAdminActivated:true,legacyMapAndStockVisible:true,otherFarmsHidden:true,at:new Date().toISOString()},null,2));
console.log('PASS: controles desligados; RLS e schema privado protegidos; titular/equipe preservados; mapa e estoque legados acessíveis somente à fazenda correta. Nenhum pagamento ou administrador comercial ativado.');
