import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {quote} from './production-backup-tools.mjs';
const mode=process.argv[2];assert.ok(['--verify-only','--close-test'].includes(mode));
const pointer='checks.local/licensing-local/latest-hosted-invitation-test.local.json',state=JSON.parse(await readFile(pointer,'utf8'));assert.ok(state.installed&&state.rehearsed&&state.closeVerified);assert.match(state.project,/^[a-z]{20}$/);
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe');
async function query(text,name,readOnly=true){const file=join(state.folder,name+'.sql');await writeFile(file,text);const r=spawnSync(cli,['db','query','--remote='+state.project,'--file',file,...(readOnly?['--read-only']:['--yes']),'--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:60000,maxBuffer:32*1024*1024});await writeFile(join(state.folder,name+'.output.private.json'),r.stdout??'');await writeFile(join(state.folder,name+'.errors.private.log'),r.stderr??'');assert.equal(r.status,0,'Conferência incompleta: '+name);return JSON.parse(r.stdout).rows;}
const [accepted]=await query(`SELECT
 (SELECT count(*) FROM licensing_private.team_invitations WHERE organization_id=${quote(state.organization)} AND state='accepted') AS accepted,
 EXISTS(SELECT 1 FROM licensing_private.team_invitations i JOIN licensing_private.memberships m ON m.organization_id=i.organization_id AND m.user_id=i.accepted_by JOIN auth.users u ON u.id=m.user_id WHERE i.organization_id=${quote(state.organization)} AND i.state='accepted' AND i.delivery='sent' AND lower(u.email)=i.email AND m.role='field_monitor' AND m.revoked_at IS NULL) AS correct_recipient_and_role,
 NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS controls_disabled,
 NOT EXISTS(SELECT 1 FROM licensing.licenses WHERE status<>'pending') AS licenses_pending,
 NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) AS real_farms_unenforced;`,'final-invitation-acceptance');
assert.ok(Number(accepted.accepted)>0&&accepted.correct_recipient_and_role&&accepted.controls_disabled&&accepted.licenses_pending&&accepted.real_farms_unenforced);
const baseline=JSON.parse(await readFile(join(state.sourceBackup,'source-snapshot.private.json'),'utf8')),snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
const live=(await query('SELECT v FROM ('+snapshot+')q(v);','final-public-preservation'))[0].v;
assert.ok(baseline.data.filter(t=>t.name.startsWith('public.')).every(t=>live.data.some(r=>r.name===t.name&&r.rows===t.rows&&r.sha256===t.sha256)),'Dados públicos mudaram: revisar antes do encerramento.');
state.manualAcceptanceVerified=true;state.publicDataPreservedAfterAcceptance=true;
if(mode==='--close-test'){
 assert.ok(!state.closed);
 const targets=[['licensing_private.team_owner','IF p_write AND NOT licensing_private.license_live(o.license_id) THEN'],['licensing.workspace_invite','IF NOT licensing_private.license_live(o.license_id) THEN'],['licensing.workspace_accept','IF NOT licensing_private.license_live(o.license_id) THEN']];
 for(const [name,needle] of targets){const before=baseline.security.functions.find(f=>f.name===name),now=live.security.functions.find(f=>f.name===name);assert.ok(before&&now);const expected=before.definition.replace(needle,needle.replace('NOT licensing_private.license_live(o.license_id)','NOT (licensing_private.license_live(o.license_id) OR licensing_private.invitation_homologation_allowed(o.id))'));assert.equal(now.definition,expected,'Rotina alterada depois do ensaio: '+name);}
 const file=join(state.folder,'invitation-closed.env');await writeFile(file,'AGRIGEST_HOSTED_TEAM_INVITES_ENABLED=false\nAGRIGEST_TEAM_MAIL_ENABLED=false\n');
 const result=spawnSync(cli,['secrets','set','--remote='+state.project,'--env-file',file,'--yes','--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:60000});await writeFile(join(state.folder,'close-function.output.private.json'),result.stdout??'');await writeFile(join(state.folder,'close-function.errors.private.log'),result.stderr??'');assert.equal(result.status,0,'Desativação da função não concluída.');state.invitationTestEnabled=false;
 await query(await readFile(join(state.folder,'close-test.sql'),'utf8'),'close-invitation-test',false);
 const [closed]=await query(`SELECT EXISTS(SELECT 1 FROM licensing_private.invitation_homologations WHERE organization_id=${quote(state.organization)} AND revoked_at IS NOT NULL) AS revoked,NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) AS controls_disabled;`,'verify-invitation-closed');assert.ok(closed.revoked&&closed.controls_disabled);
 const response=await fetch(`https://${state.project}.supabase.co/functions/v1/team-invite`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(15000)});assert.equal(response.status,503);await response.body?.cancel();state.closed=true;state.closedAt=new Date().toISOString();
}
await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(state.folder,'state.json'),JSON.stringify(state,null,2));await writeFile(join(state.folder,'final-invitation-result.json'),JSON.stringify({passed:true,accepted:true,correctRecipientAndRole:true,publicProfilesAndRecordsPreserved:true,controlsDisabled:true,closed:!!state.closed,historyPreserved:true},null,2));
console.log(mode==='--close-test'?'PASS: aceite correto conferido; perfis e registros públicos preservados; teste temporário encerrado sem excluir contas ou histórico.':'PASS: aceite pelo destinatário correto como Monitor de campo; todos os registros públicos e perfis continuam iguais ao backup.');
