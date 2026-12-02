import assert from 'node:assert/strict';
import {quote,identifier} from './production-backup-tools.mjs';
// A short-lived invitation-only grant. Never changes license_live or farm access.
export function invitationHomologationSql({project,owner,organization,license,definitions}){
 assert.match(project,/^[a-z]{20}$/);for(const id of [owner,organization,license])assert.match(id,/^[a-f0-9-]{36}$/i);
 const targets=[['licensing_private.team_owner','IF p_write AND NOT licensing_private.license_live(o.license_id) THEN'],['licensing.workspace_invite','IF NOT licensing_private.license_live(o.license_id) THEN'],['licensing.workspace_accept','IF NOT licensing_private.license_live(o.license_id) THEN']];
 const originals=[],patched=[],owners=new Set();
 for(const [name,needle] of targets){const matches=definitions.filter(f=>f.name===name);assert.equal(matches.length,1,'Definição única obrigatória: '+name);assert.match(matches[0].owner,/^[a-z_][a-z_0-9]*$/);owners.add(matches[0].owner);const body=matches[0].definition;assert.equal(body.split(needle).length,2,'Revisar função antes de adaptar: '+name);originals.push(body+';');patched.push(body.replace(needle,needle.replace('NOT licensing_private.license_live(o.license_id)','NOT (licensing_private.license_live(o.license_id) OR licensing_private.invitation_homologation_allowed(o.id))'))+';');}
 const controls=`DO $controls$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE singleton AND NOT operational_enabled AND NOT billing_enabled AND NOT offline_enabled AND NOT production_approved AND (environment IS NULL OR (environment='production' AND project_ref=${quote(project)}))) THEN RAISE EXCEPTION 'COMMERCIAL_CONTROLS_MUST_REMAIN_DISABLED';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) OR EXISTS(SELECT 1 FROM licensing.licenses WHERE status<>'pending') THEN RAISE EXCEPTION 'REVIEW_EXISTING_ACTIVATION';END IF;
END $controls$;`;
 const install=`BEGIN;SET LOCAL lock_timeout='5s';${controls}
CREATE TABLE licensing_private.invitation_homologations(
 organization_id uuid PRIMARY KEY REFERENCES licensing_private.organizations(id),created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,revoked_at timestamptz,
 CHECK(expires_at>created_at AND expires_at<=created_at+interval '24 hours'));
ALTER TABLE licensing_private.invitation_homologations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON licensing_private.invitation_homologations FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION licensing_private.invitation_homologation_allowed(p_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM licensing_private.invitation_homologations h JOIN licensing_private.organizations o ON o.id=h.organization_id JOIN licensing.licenses l ON l.id=o.license_id CROSS JOIN licensing_private.backend_configuration c
 WHERE h.organization_id=p_org AND h.revoked_at IS NULL AND h.expires_at>now() AND o.kind='farm' AND o.operational_institution_id IS NULL AND l.owner_id=o.owner_id AND l.complimentary AND NOT l.test_mode AND l.amount_minor=0 AND l.status='pending'
 AND NOT EXISTS(SELECT 1 FROM licensing_private.operational_enrollments e WHERE e.organization_id=o.id)
 AND c.singleton AND c.environment='production' AND c.project_ref=${quote(project)} AND NOT c.operational_enabled AND NOT c.billing_enabled AND NOT c.offline_enabled AND NOT c.production_approved)
$$;
REVOKE ALL ON FUNCTION licensing_private.invitation_homologation_allowed(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION licensing_private.invitation_homologation_allowed(uuid) TO ${[...owners].map(identifier).join(',')};
${patched.join('\n')}
UPDATE licensing_private.backend_configuration SET environment='production',project_ref=${quote(project)} WHERE singleton AND environment IS NULL;
INSERT INTO licensing.licenses(id,owner_id,label,kind,period,status,extras,amount_minor,complimentary,test_mode) VALUES(${quote(license)},${quote(owner)},'HOMOLOGAÇÃO CONVITE — SEM ACESSO AGRÍCOLA','farm','monthly','pending',0,0,true,false);
INSERT INTO licensing_private.organizations(id,license_id,name,kind,owner_id,operational_institution_id) VALUES(${quote(organization)},${quote(license)},'HOMOLOGAÇÃO CONVITE HOSPEDADO','farm',${quote(owner)},NULL);
INSERT INTO licensing_private.invitation_homologations(organization_id,expires_at) VALUES(${quote(organization)},now()+interval '24 hours');
${controls}
COMMIT;`;
 const close=`BEGIN;UPDATE licensing_private.invitation_homologations SET revoked_at=COALESCE(revoked_at,now()) WHERE organization_id=${quote(organization)};${originals.join('\n')}COMMIT;`;
 return {install,close};
}
