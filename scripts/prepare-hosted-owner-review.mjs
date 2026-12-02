import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {backupFolder,quote} from './production-backup-tools.mjs';
assert.equal(process.argv[2],'--read-only');
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder),backup=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
assert.ok(backup.fullBackupComplete&&backup.nativeCopyValuesVerified);
const confirmation=JSON.parse(await readFile('checks.local/licensing-local/operational-bridge-2026-11-24/ownership-confirmation.local.json','utf8'));assert.ok(confirmation.confirmedByUser);
const free=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-free-test.local.json','utf8'));assert.equal(free.project,backup.sourceProject);
const folder=join(root,'owner-review-'+randomBytes(6).toString('hex'));await mkdir(folder);
async function query(sql,name,roleCheck=false){if(roleCheck)sql="BEGIN READ ONLY;"+sql+"COMMIT;";const file=join(folder,name+'.sql');await writeFile(file,sql);const result=spawnSync(resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe'),['db','query','--remote='+backup.sourceProject,'--file',file,...(roleCheck?['--yes']:['--read-only']),'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:90000,maxBuffer:64*1024*1024});await writeFile(join(folder,name+'.output.private.json'),result.stdout??'');await writeFile(join(folder,name+'.errors.private.log'),result.stderr??'');assert.equal(result.status,0,'Conferência não concluída: '+name);return JSON.parse(result.stdout).rows;}
const [row]=await query(`SELECT l.id AS license,o.id AS organization,l.owner_id,l.status,l.extras,
 (SELECT count(*) FROM licensing_private.memberships m WHERE m.organization_id=o.id AND m.revoked_at IS NULL AND m.role='administrator') AS administrators,
 (SELECT count(*) FROM licensing_private.memberships m WHERE m.organization_id=o.id AND m.revoked_at IS NULL) AS members,
 NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS controls_disabled,
 NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) AS unenforced,
 EXISTS(SELECT 1 FROM licensing.events WHERE license_id=${quote(free.license)} AND action='grant_free') AND EXISTS(SELECT 1 FROM licensing.events WHERE license_id=${quote(free.license)} AND action='revoke_free') AND EXISTS(SELECT 1 FROM licensing.licenses WHERE id=${quote(free.license)} AND status='cancelled' AND NOT complimentary) AS manual_free_test_passed
 FROM licensing.licenses l JOIN auth.users u ON u.id=l.owner_id JOIN licensing_private.organizations o ON o.license_id=l.id JOIN public.user_profiles p ON p.id=u.id AND p.institution_id=o.operational_institution_id
 WHERE lower(u.email)=lower(${quote(confirmation.ownerEmail)}) AND u.email_confirmed_at IS NOT NULL AND o.operational_institution_id=${quote(confirmation.institutionId)} AND l.label='Grupo Delatorre';`,'owner-readiness');
assert.ok(row&&row.controls_disabled&&row.unenforced&&row.manual_free_test_passed);assert.equal(row.status,'pending');assert.equal(Number(row.administrators),3);assert.equal(Number(row.members),3);assert.equal(Number(row.extras),0);
const snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,''),[result]=await query('SELECT v FROM ('+snapshot+')q(v);','public-preservation');
const baseline=JSON.parse(await readFile(join(root,'source-snapshot.private.json'),'utf8'));assert.equal(result.v.securitySha256,baseline.securitySha256);assert.ok(baseline.data.filter(t=>t.name.startsWith('public.')).every(t=>result.v.data.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)));
const [session]=await query(`SELECT id FROM auth.sessions WHERE user_id=${quote(row.owner_id)} AND (not_after IS NULL OR not_after>now()) ORDER BY created_at DESC LIMIT 1;`,'existing-owner-session');
assert.ok(session?.id,'Entrar na conta proprietária antes de validar a consulta real.');
const claims=JSON.stringify({sub:row.owner_id,session_id:session.id,role:'authenticated',aal:'aal1'});
const [access]=await query(`DO $$ BEGIN PERFORM set_config('request.jwt.claim.sub',${quote(row.owner_id)},true);PERFORM set_config('request.jwt.claims',${quote(claims)},true);END $$;SET LOCAL ROLE authenticated;SELECT current_setting('transaction_read_only') AS read_only,licensing.owner_devices(${quote(row.license)}) AS devices,licensing.workspace_team(${quote(row.organization)}) AS team;`,'owner-rpc-read-only',true);
assert.equal(access.read_only,'on');assert.equal(access.devices.limit,6);assert.equal(access.team.limit,4);assert.equal(access.team.members.filter(member=>!member.revoked_at).length,3);
const state={folder,sourceBackup:root,project:backup.sourceProject,license:row.license,organization:row.organization,prepared:true,manualFreeTestConfirmed:true,ownerConfirmed:true,ownerRpcVerifiedReadOnly:true,administratorsPreserved:3,usersLimit:4,devicesLimit:6,controlsDisabled:true,publicDataPreserved:true,readOnly:true};
await writeFile(join(folder,'state.json'),JSON.stringify(state,null,2));await writeFile('checks.local/licensing-local/latest-hosted-owner-review.local.json',JSON.stringify(state,null,2));
console.log('PASS: cortesia fictícia concedida/retirada confirmada no servidor. Grupo Delatorre mantém titular, três administradores, licença pendente e dados públicos preservados. Consulta do proprietário preparada sem ativar bloqueios.');


