// Prepares concrete, private SQL. Does not execute it against any database.
import {readFile,writeFile,mkdir} from 'node:fs/promises';import {join,resolve} from 'node:path';import {spawnSync} from 'node:child_process';import {randomBytes,createHash} from 'node:crypto';import assert from 'node:assert/strict';import {backupFolder,quote} from './production-backup-tools.mjs';
assert.equal(process.argv[2],'--prepare-only');
const index=JSON.parse(await readFile('checks.local/latest-production-backup.local.json','utf8')),root=backupFolder(index.folder),backup=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));assert.ok(backup.fullBackupComplete&&backup.nativeCopyValuesVerified);
const owner=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-owner-review.local.json','utf8')),manager=JSON.parse(await readFile('checks.local/licensing-local/latest-hosted-platform-manager.local.json','utf8')),client=JSON.parse(await readFile('checks.local/licensing-local/latest-client-transition.local.json','utf8'));assert.ok(owner.ownerConfirmed&&manager.authorized&&client.prepared);assert.equal(owner.project,backup.sourceProject);assert.equal(client.project,backup.sourceProject);
const source=JSON.parse(await readFile(join(root,'source-snapshot.private.json'),'utf8'));assert.ok(source.data.length>=98);
const job=randomBytes(6).toString('hex'),folder=join(root,'controlled-activation-'+job);await mkdir(folder);const release='controlled-web-'+job;
const confirmation=JSON.parse(await readFile('checks.local/licensing-local/operational-bridge-2026-11-24/ownership-confirmation.local.json','utf8'));assert.ok(confirmation.confirmedByUser);
const beforeFile=join(folder,'before-state.sql');await writeFile(beforeFile,`SELECT to_jsonb(l) AS license,(SELECT coalesce(jsonb_agg(m.user_id ORDER BY m.user_id),'[]') FROM licensing_private.memberships m WHERE m.organization_id=${quote(owner.organization)} AND m.revoked_at IS NULL) AS members FROM licensing.licenses l WHERE l.id=${quote(owner.license)};`);
const read=spawnSync(resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe'),['db','query','--remote='+owner.project,'--file',beforeFile,'--read-only','--output','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:60000});assert.equal(read.status,0,'Leitura prévia não concluída.');const before=JSON.parse(read.stdout).rows[0];assert.equal(before.license.status,'pending');assert.equal(before.members.length,3);await writeFile(join(folder,'before-state.private.json'),JSON.stringify(before,null,2));
const snapshot=(await readFile('licensing-server-local/release/snapshot.sql','utf8')).replace(/;\s*$/,'');
const preserve=name=>`CREATE TEMP TABLE ${name} ON COMMIT DROP AS SELECT v->'data' AS data FROM (${snapshot})q(v);`;
const preserved=name=>`DO $$ BEGIN IF EXISTS(SELECT 1 FROM jsonb_array_elements((SELECT data FROM ${name}))b WHERE b->>'name' LIKE 'public.%' AND NOT EXISTS(SELECT 1 FROM (${snapshot})q(v),LATERAL jsonb_array_elements(v->'data')a WHERE a=b)) THEN RAISE EXCEPTION 'PUBLIC_RECORDS_CHANGED_ABORT';END IF;END $$;`;
const activation=`-- PRIVATE: proposed controlled WEB pilot; courtesy 30 days; no billing. Execute only after the coordinated window.
BEGIN;SET LOCAL lock_timeout='3s';SELECT pg_advisory_xact_lock(hashtextextended('agrigest-controlled-activation',0));
-- NOWAIT refuses an occupied write window; SHARE permits existing readers.
DO $$ DECLARE relation text;BEGIN FOR relation IN SELECT format('%I.%I',n.nspname,c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.oid LOOP EXECUTE 'LOCK TABLE '||relation||' IN SHARE MODE NOWAIT';END LOOP;END $$;
${preserve('activation_public_before')}
DO $$ DECLARE target licensing.licenses;BEGIN
 IF NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE environment='production' AND project_ref=${quote(owner.project)} AND NOT operational_enabled AND NOT billing_enabled AND NOT offline_enabled AND NOT production_approved) OR EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) THEN RAISE EXCEPTION 'EXPECTED_DISABLED_BACKEND_REQUIRED';END IF;
 SELECT * INTO target FROM licensing.licenses WHERE id=${quote(owner.license)} FOR UPDATE;
 IF target.id IS NULL OR target.status<>'pending' OR target.extras<>0 OR target.test_mode OR target.amount_minor<>0 THEN RAISE EXCEPTION 'INITIAL_PENDING_LICENSE_REQUIRED';END IF;
 IF NOT EXISTS(SELECT 1 FROM licensing_private.organizations o JOIN public.user_profiles p ON p.id=o.owner_id JOIN auth.users u ON u.id=o.owner_id WHERE o.id=${quote(owner.organization)} AND o.license_id=target.id AND o.operational_institution_id=p.institution_id AND o.operational_institution_id=${quote(confirmation.institutionId)} AND target.owner_id=o.owner_id AND lower(u.email)=lower(${quote(confirmation.ownerEmail)}) AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'OWNER_LINK_CHANGED';END IF;
 IF (SELECT coalesce(jsonb_agg(user_id ORDER BY user_id),'[]') FROM licensing_private.memberships WHERE organization_id=${quote(owner.organization)} AND revoked_at IS NULL)<>${quote(JSON.stringify(before.members))}::jsonb THEN RAISE EXCEPTION 'TEAM_IDENTITIES_CHANGED';END IF;
 IF (SELECT count(*) FROM licensing_private.memberships WHERE organization_id=${quote(owner.organization)} AND revoked_at IS NULL)<>3 OR EXISTS(SELECT 1 FROM licensing_private.memberships WHERE organization_id=${quote(owner.organization)} AND revoked_at IS NULL AND role<>'administrator') THEN RAISE EXCEPTION 'TEAM_CHANGED';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.devices WHERE license_id=target.id AND revoked_at IS NULL) THEN RAISE EXCEPTION 'EXISTING_DEVICE_REQUIRES_REVIEW';END IF;
 IF NOT EXISTS(SELECT 1 FROM licensing_private.platform_admins a JOIN auth.users u ON u.id=a.user_id JOIN auth.mfa_factors f ON f.user_id=u.id WHERE a.user_id=${quote(manager.account)} AND a.require_mfa AND f.status='verified' AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'CONFIRMED_MANAGER_MFA_REQUIRED';END IF;
END $$;
INSERT INTO licensing_private.publication_approvals(release_id,hosted_backend_verified,clients_verified,mail_verified,rollback_verified) VALUES(${quote(release)},true,true,true,true);
UPDATE licensing.licenses SET status='active',complimentary=true,valid_until=now()+interval '30 days',updated_at=now() WHERE id=${quote(owner.license)};
UPDATE licensing_private.backend_configuration SET operational_enabled=true,production_approved=true,offline_enabled=true,billing_enabled=false;
UPDATE licensing_private.operational_enrollments SET enforce=true WHERE organization_id=${quote(owner.organization)};
INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(${quote(owner.license)},${quote(manager.account)},'controlled_web_activation',jsonb_build_object('release',${quote(release)},'performed_via','authorized_database_maintenance','scope','Group Delatorre WEB pilot only','courtesy_days',30,'billing',false,'native_rollout_approved',false));
${preserved('activation_public_before')}
COMMIT;`;
const rollback=`-- PRIVATE: stop offline issuance first. Directed return; no full dump restore.
BEGIN;SET LOCAL lock_timeout='3s';SELECT pg_advisory_xact_lock(hashtextextended('agrigest-controlled-activation',0));
${preserve('rollback_public_before')}
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM licensing.events WHERE license_id=${quote(owner.license)} AND action='controlled_web_activation' AND details->>'release'=${quote(release)}) OR EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce AND organization_id<>${quote(owner.organization)}) THEN RAISE EXCEPTION 'CONTROLLED_ROLLOUT_REQUIRED';END IF;END $$;
UPDATE licensing_private.devices SET revoked_at=now() WHERE license_id=${quote(owner.license)} AND revoked_at IS NULL;
UPDATE licensing_private.device_requests SET state='rejected',reviewed_at=now(),reviewed_by=${quote(manager.account)},version=gen_random_uuid() WHERE license_id=${quote(owner.license)} AND state='pending';
UPDATE licensing.licenses SET status=${quote(before.license.status)},complimentary=${before.license.complimentary?'true':'false'},valid_until=${before.license.valid_until?quote(before.license.valid_until)+'::timestamptz':'NULL'},updated_at=now() WHERE id=${quote(owner.license)};
UPDATE licensing_private.operational_enrollments SET enforce=false WHERE organization_id=${quote(owner.organization)};
UPDATE licensing_private.backend_configuration SET operational_enabled=false,production_approved=false,offline_enabled=false,billing_enabled=false;
INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(${quote(owner.license)},${quote(manager.account)},'controlled_web_return',jsonb_build_object('release',${quote(release)},'performed_via','authorized_database_maintenance','later_records_preserved',true));
${preserved('rollback_public_before')}
COMMIT;`;
await writeFile(join(folder,'activate.private.sql'),activation);await writeFile(join(folder,'return.private.sql'),rollback);
const sha=text=>createHash('sha256').update(text).digest('hex'),state={folder,sourceBackup:root,project:owner.project,organization:owner.organization,license:owner.license,release,activationSha256:sha(activation),returnSha256:sha(rollback),proposedCourtesyDays:30,prepared:true,rehearsed:false,transactionalWriteLock:true,windowConfirmed:false,activated:false,mainRollout:false};await writeFile(join(folder,'state.json'),JSON.stringify(state,null,2));await writeFile('checks.local/licensing-local/latest-controlled-activation.local.json',JSON.stringify(state,null,2));console.log('PASS: scripts privados preparados para piloto WEB de uma única fazenda, cortesia proposta de 30 dias, offline separado e retorno preservando dados. Não executados.');
