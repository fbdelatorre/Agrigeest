-- Perfil comercial explícito. Aplicar após a estrutura de licenças e vínculos.
-- Não ativa recursos, não converte licenças e não modifica registros existentes.
BEGIN;
CREATE TABLE IF NOT EXISTS licensing_private.backend_configuration(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 environment text CHECK(environment IN ('sandbox','production')),project_ref text CHECK(project_ref ~ '^[a-z]{20}$'),
 operational_enabled boolean NOT NULL DEFAULT false,billing_enabled boolean NOT NULL DEFAULT false,
 offline_enabled boolean NOT NULL DEFAULT false,production_approved boolean NOT NULL DEFAULT false,
 CHECK((environment IS NULL)=(project_ref IS NULL)),
 CHECK(environment IS NOT NULL OR NOT (operational_enabled OR billing_enabled OR offline_enabled OR production_approved)),
 CHECK(environment IS DISTINCT FROM 'production' OR production_approved OR NOT (operational_enabled OR billing_enabled OR offline_enabled)));
ALTER TABLE licensing_private.backend_configuration ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON licensing_private.backend_configuration FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO licensing_private.backend_configuration(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION licensing_private.guard_backend_environment() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
 IF OLD.environment IS NOT NULL AND (NEW.environment IS DISTINCT FROM OLD.environment OR NEW.project_ref IS DISTINCT FROM OLD.project_ref) THEN RAISE EXCEPTION 'BACKEND_ENVIRONMENT_IMMUTABLE';END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS immutable_backend_environment ON licensing_private.backend_configuration;
CREATE TRIGGER immutable_backend_environment BEFORE UPDATE ON licensing_private.backend_configuration FOR EACH ROW EXECUTE FUNCTION licensing_private.guard_backend_environment();
CREATE OR REPLACE FUNCTION licensing_private.backend_environment() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ DECLARE result text;BEGIN
 SELECT environment INTO result FROM licensing_private.backend_configuration WHERE singleton;
 IF result IS NULL THEN RAISE EXCEPTION 'BACKEND_NOT_CONFIGURED' USING ERRCODE='42501';END IF;RETURN result;
END $$;
CREATE OR REPLACE FUNCTION licensing_private.require_backend(p_environment text DEFAULT NULL,p_capability text DEFAULT 'access') RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ DECLARE c licensing_private.backend_configuration;BEGIN
 SELECT * INTO c FROM licensing_private.backend_configuration WHERE singleton;
 IF c.environment IS NULL THEN RAISE EXCEPTION 'BACKEND_NOT_CONFIGURED' USING ERRCODE='42501';END IF;
 IF p_environment IS NOT NULL AND p_environment IS DISTINCT FROM c.environment THEN RAISE EXCEPTION 'BILLING_ENVIRONMENT_MISMATCH';END IF;
 IF NOT c.operational_enabled OR (c.environment='production' AND NOT c.production_approved)
 OR p_capability IS NULL OR p_capability NOT IN ('access','billing','offline')
 OR (p_capability='billing' AND NOT c.billing_enabled) OR (p_capability='offline' AND NOT c.offline_enabled) THEN RAISE EXCEPTION 'BACKEND_CAPABILITY_DISABLED' USING ERRCODE='42501';END IF;
END $$;
CREATE OR REPLACE FUNCTION licensing_private.license_environment(p_license uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM licensing.licenses l CROSS JOIN licensing_private.backend_configuration c WHERE c.singleton AND c.environment IS NOT NULL AND l.id=p_license AND l.test_mode=(c.environment='sandbox'))
$$;
CREATE OR REPLACE FUNCTION licensing_private.require_license_environment(p_license uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF NOT licensing_private.license_environment(p_license) THEN RAISE EXCEPTION 'LICENSE_ENVIRONMENT_MISMATCH' USING ERRCODE='42501';END IF;
END $$;
-- Nome mantido para compatibilidade das chamadas internas já auditadas.
CREATE OR REPLACE FUNCTION licensing_private.require_pilot_billing(p_license uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.team_actor();PERFORM licensing_private.backend_environment();
 IF p_license IS NOT NULL THEN PERFORM licensing_private.require_license_environment(p_license);END IF;
END $$;
CREATE OR REPLACE FUNCTION licensing.admin_set_test_mode(p_license uuid,p_enabled boolean,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.require_admin();RAISE EXCEPTION 'LICENSE_ENVIRONMENT_IMMUTABLE';
END $$;
REVOKE ALL ON FUNCTION licensing_private.guard_backend_environment(),licensing_private.backend_environment(),licensing_private.require_backend(text,text),licensing_private.license_environment(uuid),licensing_private.require_license_environment(uuid),licensing_private.require_pilot_billing(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- As definições seguintes preservam assinatura, contexto e controles originais.

CREATE OR REPLACE FUNCTION licensing_private.device_actor(p_license uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 BEGIN PERFORM licensing_private.team_actor();EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION 'DEVICE_SESSION_REQUIRED' USING ERRCODE='42501';END;
 IF NOT EXISTS(SELECT 1 FROM licensing.licenses l WHERE l.id=p_license AND (l.owner_id=auth.uid() OR EXISTS(SELECT 1 FROM licensing_private.organizations o JOIN licensing_private.memberships m ON m.organization_id=o.id WHERE o.license_id=l.id AND m.user_id=auth.uid() AND m.revoked_at IS NULL))) THEN RAISE EXCEPTION 'LICENSE_MEMBERSHIP_REQUIRED' USING ERRCODE='42501';END IF;
 PERFORM licensing_private.require_license_environment(p_license);RETURN auth.uid();
END $function$;

CREATE OR REPLACE FUNCTION licensing_private.device_owner(p_license uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM licensing.licenses l JOIN auth.users u ON u.id=l.owner_id WHERE l.id=p_license AND l.owner_id=auth.uid() AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.sessions s WHERE s.user_id=auth.uid() AND s.id::text=auth.jwt()->>'session_id' AND (s.not_after IS NULL OR s.not_after>now())) THEN RAISE EXCEPTION 'DEVICE_SESSION_REQUIRED' USING ERRCODE='42501';END IF;
 PERFORM licensing_private.require_license_environment(p_license);
 RETURN auth.uid();
END $function$;

CREATE OR REPLACE FUNCTION licensing_private.team_owner(p_org uuid, p_write boolean DEFAULT true)
 RETURNS licensing_private.organizations
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE o licensing_private.organizations;BEGIN
 PERFORM licensing_private.team_actor();SELECT * INTO o FROM licensing_private.organizations WHERE id=p_org AND owner_id=auth.uid();
 IF NOT FOUND THEN RAISE EXCEPTION 'TEAM_OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 PERFORM licensing_private.require_license_environment(o.license_id);
 IF p_write AND NOT licensing_private.license_live(o.license_id) THEN RAISE EXCEPTION 'ACTIVE_LICENSE_REQUIRED';END IF;
 RETURN o;
END $function$;

CREATE OR REPLACE FUNCTION licensing_private.workspace_initialize_before_paid_company(p_license uuid, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<initialize_op>>
DECLARE l licensing.licenses; result uuid;BEGIN
 PERFORM licensing_private.team_actor();SELECT * INTO l FROM licensing.licenses WHERE id=p_license FOR UPDATE;
 IF NOT FOUND OR l.owner_id<>auth.uid() THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 PERFORM licensing_private.require_license_environment(l.id);
 IF NOT licensing_private.license_live(l.id) THEN RAISE EXCEPTION 'ACTIVE_LICENSE_REQUIRED';END IF;
 IF l.institution_id IS NOT NULL THEN RAISE EXCEPTION 'EXISTING_INSTITUTION_REQUIRES_REVIEW';END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('workspace_initialize',p_license)) THEN SELECT r.result INTO result FROM licensing_private.requests r WHERE id=p_request;RETURN result;END IF;
 INSERT INTO licensing_private.organizations(license_id,name,kind,owner_id) VALUES(l.id,l.label,l.kind,l.owner_id) ON CONFLICT(license_id) DO NOTHING RETURNING id INTO result;
 IF result IS NULL THEN SELECT id INTO result FROM licensing_private.organizations WHERE license_id=l.id;
 ELSE INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(l.id,auth.uid(),'workspace_created',jsonb_build_object('organization_id',result));END IF;
 UPDATE licensing_private.requests r SET result=initialize_op.result WHERE r.id=p_request;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION licensing_private.license_live(p_license uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT EXISTS(SELECT 1 FROM licensing.licenses WHERE id=p_license AND licensing_private.license_environment(id) AND EXISTS(SELECT 1 FROM licensing_private.backend_configuration c WHERE c.singleton AND c.operational_enabled AND (c.environment<>'production' OR c.production_approved)) AND status='active' AND (valid_until IS NULL OR valid_until>now())) $function$;

CREATE OR REPLACE FUNCTION licensing.workspace_can(p_farm uuid, p_module text, p_write boolean DEFAULT false, p_author uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE f licensing_private.organizations; path record; allowed boolean; live boolean;BEGIN
 BEGIN BEGIN PERFORM licensing_private.team_actor();EXCEPTION WHEN insufficient_privilege THEN RAISE EXCEPTION 'DEVICE_SESSION_REQUIRED' USING ERRCODE='42501';END;EXCEPTION WHEN insufficient_privilege THEN RETURN false;END;
 IF p_module IS NULL OR p_module NOT IN ('areas','maps','inventory','operations','maintenance','monitoring','recommendations','rainfall','precision') OR p_write IS NULL THEN RETURN false;END IF;
 SELECT * INTO f FROM licensing_private.organizations WHERE id=p_farm AND kind='farm';IF NOT FOUND OR NOT licensing_private.license_environment(f.license_id) THEN RETURN false;END IF;
 FOR path IN
  SELECT f.license_id AS license_id,CASE WHEN f.owner_id=auth.uid() THEN 'owner' ELSE m.role END AS role,false AS consulting
   FROM (SELECT 1) a LEFT JOIN licensing_private.memberships m ON m.organization_id=f.id AND m.user_id=auth.uid() AND m.revoked_at IS NULL WHERE f.owner_id=auth.uid() OR m.id IS NOT NULL
  UNION ALL
  SELECT c.license_id,CASE WHEN c.owner_id=auth.uid() THEN 'consultant' ELSE m.role END,true
   FROM licensing_private.organizations c LEFT JOIN licensing_private.memberships m ON m.organization_id=c.id AND m.user_id=auth.uid() AND m.revoked_at IS NULL
   LEFT JOIN licensing_private.farm_consultants g ON g.farm_id=f.id AND g.consultancy_id=c.id AND g.revoked_at IS NULL
   WHERE c.kind='consultancy' AND (c.owner_id=auth.uid() OR m.id IS NOT NULL) AND (f.owner_id=c.owner_id OR g.id IS NOT NULL)
    AND (c.owner_id=auth.uid() OR EXISTS(SELECT 1 FROM licensing_private.farm_delegations d WHERE d.membership_id=m.id AND d.farm_id=f.id AND (d.grant_id=g.id OR (d.grant_id IS NULL AND f.owner_id=c.owner_id))))
 LOOP
  IF NOT licensing_private.license_environment(path.license_id) THEN CONTINUE;END IF;
  allowed:=CASE WHEN path.role='field_monitor' THEN p_module IN ('monitoring','rainfall') OR (NOT p_write AND p_module='areas')
    WHEN path.consulting THEN p_module IN ('areas','maps','inventory','operations','monitoring','recommendations','rainfall') AND (NOT p_write OR p_module IN ('monitoring','recommendations','rainfall'))
    ELSE true END;
  IF p_write AND path.role='field_monitor' AND p_author IS NOT NULL AND p_author<>auth.uid() THEN allowed:=false;END IF;
  live:=licensing_private.license_live(f.license_id) AND licensing_private.license_live(path.license_id) AND licensing_private.session_device(path.license_id)
   AND licensing_private.team_used((SELECT id FROM licensing_private.organizations WHERE license_id=path.license_id))<=licensing_private.team_limit(path.license_id);
  IF allowed AND (NOT p_write OR live) THEN RETURN true;END IF;
 END LOOP;RETURN false;
END $function$;

CREATE OR REPLACE FUNCTION licensing_private.paid_company_ready(p_license uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT 1 FROM licensing.licenses l JOIN licensing.provider_payments p ON p.license_id=l.id AND p.environment=licensing_private.backend_environment()
 JOIN licensing_private.billing_contracts b ON b.environment=p.environment AND b.subscription_id=p.subscription_id AND b.license_id=l.id AND b.customer_id=p.customer_id
 WHERE l.id=p_license AND licensing_private.license_environment(l.id) AND NOT l.complimentary AND l.amount_minor>0 AND licensing_private.license_live(l.id)
 AND b.request_id=l.billing_checkout_id AND p.eligible AND NOT p.has_refund AND p.paid_on IS NOT NULL
 AND p.status IN ('RECEIVED','CONFIRMED','DUNNING_RECEIVED') AND (p.due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')<=now() AND p.coverage_until>now());
$function$;

CREATE OR REPLACE FUNCTION licensing.operational_company_choices()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 PERFORM licensing_private.require_pilot_billing();
 RETURN jsonb_build_object('licenses',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',l.id,'name',l.label,'kind',l.kind,'version',l.updated_at,'ready',licensing_private.paid_company_ready(l.id),'users_limit',4+l.extras) ORDER BY l.label,l.id)
 FROM licensing.licenses l WHERE l.owner_id=auth.uid() AND licensing_private.license_environment(l.id) AND NOT l.complimentary AND NOT EXISTS(SELECT 1 FROM licensing_private.organizations o WHERE o.license_id=l.id)),'[]'),
 'companies',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'kind',o.kind,'license_id',l.id,'version',l.updated_at,'replaceable',l.complimentary AND NOT EXISTS(SELECT 1 FROM licensing_private.billing_contracts b WHERE b.license_id=l.id),'users_used',1+licensing_private.team_used(o.id)) ORDER BY o.name,o.id)
 FROM licensing_private.organizations o JOIN licensing.licenses l ON l.id=o.license_id WHERE o.owner_id=auth.uid() AND l.owner_id=auth.uid() AND licensing_private.license_environment(l.id)),'[]'));
END $function$;

CREATE OR REPLACE FUNCTION licensing.operational_bind_license(p_license uuid, p_license_version timestamp with time zone, p_organization uuid, p_previous_license uuid, p_previous_version timestamp with time zone, p_name text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
<<bind_op>>
DECLARE l licensing.licenses;old licensing.licenses;o licensing_private.organizations;result uuid;institution uuid;device_cap integer;BEGIN
 PERFORM licensing_private.require_pilot_billing();
 IF p_organization IS NOT NULL THEN
  SELECT * INTO o FROM licensing_private.organizations WHERE id=p_organization FOR UPDATE;
  IF NOT FOUND OR o.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'COMPANY_OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 END IF;
 PERFORM 1 FROM licensing.licenses WHERE id IN (p_license,p_previous_license) ORDER BY id FOR UPDATE;
 SELECT * INTO l FROM licensing.licenses WHERE id=p_license;
 IF NOT FOUND OR l.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('bind_paid_company',p_license,p_license_version,p_organization,p_previous_license,p_previous_version,p_name)) THEN
  SELECT r.result INTO result FROM licensing_private.requests r WHERE r.id=p_request;RETURN result;
 END IF;
 IF l.updated_at IS DISTINCT FROM p_license_version THEN RAISE EXCEPTION 'PLAN_VERSION_CHANGED';END IF;
 IF NOT licensing_private.paid_company_ready(l.id) THEN RAISE EXCEPTION 'VERIFIED_PAYMENT_REQUIRED';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.organizations WHERE license_id=l.id) THEN RAISE EXCEPTION 'LICENSE_ALREADY_LINKED';END IF;
 IF p_organization IS NOT NULL THEN
  SELECT * INTO old FROM licensing.licenses WHERE id=o.license_id;
  IF o.license_id IS DISTINCT FROM p_previous_license OR old.updated_at IS DISTINCT FROM p_previous_version THEN RAISE EXCEPTION 'PLAN_VERSION_CHANGED';END IF;
  IF old.owner_id IS DISTINCT FROM auth.uid() OR NOT licensing_private.license_environment(old.id) OR NOT old.complimentary OR EXISTS(SELECT 1 FROM licensing_private.billing_contracts WHERE license_id=old.id) THEN RAISE EXCEPTION 'COMPLIMENTARY_REPLACEMENT_ONLY';END IF;
  IF o.kind IS DISTINCT FROM l.kind THEN RAISE EXCEPTION 'COMPANY_KIND_MISMATCH';END IF;
  IF licensing_private.team_used(o.id)>licensing_private.team_limit(l.id) THEN RAISE EXCEPTION 'TEAM_CAPACITY_IN_USE';END IF;
  device_cap:=(CASE WHEN l.kind='farm' THEN 6 ELSE 5 END)+2*least(l.extras,COALESCE((SELECT min(target_extras) FROM licensing_private.subscription_changes WHERE license_id=l.id AND action='extras' AND state IN ('pending','processing','failed','review','scheduled')),l.extras));
  IF (SELECT count(*) FROM licensing_private.devices WHERE license_id=l.id AND revoked_at IS NULL)>device_cap THEN RAISE EXCEPTION 'DEVICE_CAPACITY_IN_USE';END IF;
  -- Só a referência de licença muda. Identidade, nome, equipe, convites,
  -- delegações, talhões e todos os lançamentos permanecem na mesma empresa.
  UPDATE licensing_private.organizations SET license_id=l.id WHERE id=o.id;
  UPDATE licensing.licenses SET status='cancelled',updated_at=clock_timestamp() WHERE id=old.id;
  UPDATE licensing_private.devices SET revoked_at=clock_timestamp() WHERE license_id=old.id AND revoked_at IS NULL;
  UPDATE licensing_private.device_requests SET state='rejected',reviewed_at=clock_timestamp(),reviewed_by=auth.uid(),version=gen_random_uuid() WHERE license_id=old.id AND state='pending';
  INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(old.id,auth.uid(),'courtesy_replaced',jsonb_build_object('organization_id',o.id,'new_license',l.id,'devices_require_approval',true));
  result:=o.id;
 ELSE
  IF p_previous_license IS NOT NULL OR p_previous_version IS NOT NULL THEN RAISE EXCEPTION 'INVALID_COMPANY_SELECTION';END IF;
  IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 2 AND 150 THEN RAISE EXCEPTION 'INVALID_COMPANY_NAME';END IF;
  result:=gen_random_uuid();
  IF l.kind='farm' THEN
   institution:=gen_random_uuid();
   INSERT INTO licensing_private.company_provisioning(transaction_id,actor_id,institution_id) VALUES(txid_current(),auth.uid(),institution);
   INSERT INTO public.institutions(id,name,created_by) VALUES(institution,btrim(p_name),auth.uid());
   DELETE FROM licensing_private.company_provisioning WHERE institution_id=bind_op.institution;
  END IF;
  INSERT INTO licensing_private.organizations(id,license_id,name,kind,owner_id,operational_institution_id) VALUES(result,l.id,btrim(p_name),l.kind,auth.uid(),institution);
  IF institution IS NOT NULL THEN INSERT INTO licensing_private.operational_enrollments(institution_id,organization_id,enforce) VALUES(institution,result,true);END IF;
 END IF;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(l.id,auth.uid(),'paid_company_linked',jsonb_build_object('organization_id',result,'previous_license',p_previous_license,'new_company',p_organization IS NULL));
 UPDATE licensing_private.requests r SET result=bind_op.result WHERE r.id=p_request;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION licensing.operational_plans()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;BEGIN
 PERFORM licensing_private.team_actor();
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',l.id,'name',l.label,'kind',l.kind,'period',l.period,'status',l.status,'active',licensing_private.license_live(l.id),'version',l.updated_at,'owner',l.owner_id=auth.uid(),'complimentary',l.complimentary,'valid_until',l.valid_until,'extras',l.extras,
  'superseded',EXISTS(SELECT 1 FROM licensing.events WHERE license_id=l.id AND action='courtesy_replaced'),
  'amount_minor',CASE WHEN l.owner_id=auth.uid() THEN l.amount_minor ELSE NULL END,
  'users_used',CASE WHEN o.id IS NOT NULL THEN 1+licensing_private.team_used(o.id) ELSE 1 END,'users_limit',4+l.extras,
  'devices_used',(SELECT count(*) FROM licensing_private.devices d WHERE d.license_id=l.id AND d.revoked_at IS NULL),'devices_limit',(CASE WHEN l.kind='farm' THEN 6 ELSE 5 END)+2*l.extras,
  'local_action_available',l.owner_id=auth.uid() AND licensing_private.license_environment(l.id) AND l.complimentary AND NOT EXISTS(SELECT 1 FROM licensing.events WHERE license_id=l.id AND action='courtesy_replaced')) ORDER BY l.label,l.id),'[]') INTO result
 FROM licensing.licenses l LEFT JOIN licensing_private.organizations o ON o.license_id=l.id
 WHERE licensing_private.license_environment(l.id) AND (l.owner_id=auth.uid() OR EXISTS(SELECT 1 FROM licensing_private.memberships m WHERE m.organization_id=o.id AND m.user_id=auth.uid() AND m.revoked_at IS NULL));
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION licensing.operational_plan_action(p_license uuid, p_action text, p_version timestamp with time zone, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE l licensing.licenses;previous licensing_private.requests;BEGIN
 PERFORM licensing_private.backend_environment();
 PERFORM licensing_private.team_actor();SELECT * INTO l FROM licensing.licenses WHERE id=p_license FOR UPDATE;
 IF NOT FOUND OR l.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 PERFORM licensing_private.require_license_environment(l.id);
 IF p_action IS NULL OR p_action NOT IN ('cancel','request_reactivation') OR p_request IS NULL THEN RAISE EXCEPTION 'INVALID_PLAN_ACTION';END IF;
 SELECT * INTO previous FROM licensing_private.requests WHERE id=p_request;
 IF FOUND THEN
  IF previous.actor_id IS DISTINCT FROM auth.uid() OR previous.payload IS DISTINCT FROM jsonb_build_array('owner_action',p_license,p_action) THEN RAISE EXCEPTION 'REQUEST_CONFLICT';END IF;
  RETURN;
 END IF;
 IF p_version IS DISTINCT FROM l.updated_at THEN RAISE EXCEPTION 'PLAN_VERSION_CHANGED';END IF;
 IF (p_action='cancel' AND l.status NOT IN ('active','reactivation_requested')) OR (p_action='request_reactivation' AND l.status<>'cancelled') THEN RAISE EXCEPTION 'PLAN_ACTION_UNAVAILABLE';END IF;
 PERFORM licensing.owner_license_action(p_license,p_action,p_request);
END $function$;

CREATE OR REPLACE FUNCTION licensing.admin_pending_reactivations()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;BEGIN
 PERFORM licensing_private.require_admin();
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',l.id,'name',l.label,'owner_email',u.email,'kind',l.kind,'version',l.updated_at,'valid_until',l.valid_until,'complimentary',l.complimentary) ORDER BY l.updated_at,l.id),'[]') INTO result
 FROM licensing.licenses l JOIN auth.users u ON u.id=l.owner_id WHERE licensing_private.license_environment(l.id) AND l.status='reactivation_requested';RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION licensing.admin_approve_reactivation(p_license uuid, p_version timestamp with time zone, p_reason text, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE l licensing.licenses;actor uuid;BEGIN
 PERFORM licensing_private.backend_environment();
 actor:=licensing_private.require_admin();SELECT * INTO l FROM licensing.licenses WHERE id=p_license FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LICENSE_NOT_FOUND';END IF;
 IF NOT licensing_private.license_environment(l.id) OR NOT l.complimentary THEN RAISE EXCEPTION 'COMPLIMENTARY_REACTIVATION_REQUIRED';END IF;
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 3 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED';END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('approve_complimentary_reactivation',p_license,p_version,btrim(p_reason))) THEN RETURN;END IF;
 IF l.status<>'reactivation_requested' OR l.updated_at IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'REACTIVATION_CHANGED';END IF;
 IF l.valid_until IS NOT NULL AND l.valid_until<=now() THEN RAISE EXCEPTION 'REACTIVATION_VALIDITY_EXPIRED';END IF;
 UPDATE licensing.licenses SET status='active',updated_at=now() WHERE id=l.id;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(l.id,actor,'reactivation_approved',jsonb_build_object('reason',btrim(p_reason),'previous_status',l.status,'previous_version',l.updated_at,'complimentary',true,'local_only',false));
END $function$;

CREATE OR REPLACE FUNCTION licensing.start_purchase(p_kind text, p_period text, p_label text, p_extras integer, p_expected_minor bigint, p_environment text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 PERFORM licensing_private.require_pilot_billing();PERFORM licensing_private.require_backend(p_environment,'billing');
 RETURN licensing_private.start_purchase_before_pilot_billing(p_kind,p_period,p_label,p_extras,p_expected_minor,p_environment,p_request);
END $function$;

CREATE OR REPLACE FUNCTION licensing.reserve_checkout(p_license uuid, p_request uuid, p_environment text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 PERFORM licensing_private.require_pilot_billing(p_license);PERFORM licensing_private.require_backend(p_environment,'billing');RETURN licensing_private.reserve_checkout_before_pilot_billing(p_license,p_request,p_environment);
END $function$;

CREATE OR REPLACE FUNCTION licensing.request_extra_change(p_license uuid, p_extras integer, p_expected_minor bigint, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN
 PERFORM licensing_private.require_backend(NULL,'billing');
 PERFORM licensing_private.require_pilot_billing(p_license);RETURN licensing_private.request_extra_change_before_pilot_billing(p_license,p_extras,p_expected_minor,p_request);
END $function$;

CREATE OR REPLACE FUNCTION licensing.operational_offline_authorization(p_license uuid, p_installation uuid, p_secret text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE institution uuid;farm licensing_private.organizations;source licensing_private.organizations;role_name text;consulting boolean;expires timestamptz;permissions jsonb;BEGIN
 PERFORM licensing_private.require_pilot_billing();PERFORM licensing_private.require_backend(NULL,'offline');institution:=licensing.current_institution();
 SELECT o.* INTO farm FROM licensing_private.organizations o JOIN licensing_private.operational_enrollments e ON e.organization_id=o.id WHERE e.institution_id=institution AND e.enforce;
 IF farm.id IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(licensing.operational_device_licenses()) v WHERE v->>'license_id'=p_license::text) THEN RAISE EXCEPTION 'FARM_ACCESS_REQUIRED' USING ERRCODE='42501';END IF;
 IF NOT licensing.device_access(p_license,p_installation,p_secret) OR NOT licensing_private.license_live(farm.license_id) THEN RAISE EXCEPTION 'OFFLINE_DEVICE_REQUIRED' USING ERRCODE='42501';END IF;
 SELECT * INTO source FROM licensing_private.organizations WHERE license_id=p_license;
 IF source.id IS NULL OR licensing_private.team_used(source.id)>licensing_private.team_limit(p_license) THEN RAISE EXCEPTION 'OFFLINE_CAPACITY_REQUIRED' USING ERRCODE='42501';END IF;
 consulting:=source.id<>farm.id;
 role_name:=CASE WHEN source.owner_id=auth.uid() THEN CASE WHEN consulting THEN 'consultant' ELSE 'owner' END ELSE (SELECT role FROM licensing_private.memberships WHERE organization_id=source.id AND user_id=auth.uid() AND revoked_at IS NULL) END;
 IF role_name IS NULL THEN RAISE EXCEPTION 'TEAM_SESSION_REQUIRED' USING ERRCODE='42501';END IF;
 expires:=least(now()+interval '7 days',(SELECT valid_until FROM licensing.licenses WHERE id=farm.license_id),(SELECT valid_until FROM licensing.licenses WHERE id=p_license));
 SELECT jsonb_object_agg(module,jsonb_build_object('read',CASE WHEN role_name='field_monitor' THEN module IN ('areas','monitoring','rainfall') ELSE module IN ('areas','monitoring','recommendations','rainfall') END,
 'write',CASE WHEN role_name='field_monitor' THEN module IN ('monitoring','rainfall') ELSE module IN ('monitoring','recommendations','rainfall') END)) INTO permissions
 FROM unnest(ARRAY['areas','maps','inventory','operations','maintenance','monitoring','recommendations','rainfall','precision']) module;
 RETURN jsonb_build_object('version',1,'aud','agrigest-offline-v1:'||(SELECT project_ref FROM licensing_private.backend_configuration WHERE singleton),'sub',auth.uid(),'session_id',auth.jwt()->>'session_id','installation',p_installation,'proof_hash',encode(sha256(convert_to(p_secret,'UTF8')),'hex'),
 'source_license',p_license,'institution_id',institution,'name',farm.name,'license_id',farm.license_id,'role',role_name,'permissions',permissions,'issued_at',extract(epoch FROM now())::bigint,'expires_at',floor(extract(epoch FROM expires))::bigint);
END $function$;

CREATE OR REPLACE FUNCTION licensing.admin_create_license(p_owner uuid, p_label text, p_kind text, p_period text, p_amount bigint, p_extras integer, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid; created_id uuid; unit bigint; BEGIN
 actor:=licensing_private.require_admin();PERFORM licensing_private.backend_environment();
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_owner AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'VERIFIED_OWNER_REQUIRED';END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('create',p_owner,p_label,p_kind,p_period,p_amount,p_extras)) THEN SELECT result INTO created_id FROM licensing_private.requests WHERE id=p_request;RETURN created_id;END IF;
 IF p_extras>0 THEN
  SELECT unit_minor INTO unit FROM licensing.extra_prices WHERE kind=p_kind AND period=p_period;
  IF unit IS NULL THEN RAISE EXCEPTION 'EXTRA_PRICE_NOT_CONFIGURED';END IF;
  IF p_amount-p_extras::bigint*unit<=0 THEN RAISE EXCEPTION 'INVALID_EXTRA_TOTAL';END IF;
 END IF;
 INSERT INTO licensing.licenses(owner_id,label,kind,period,amount_minor,extras,extra_unit_minor,test_mode) VALUES(p_owner,btrim(p_label),p_kind,p_period,p_amount,p_extras,unit,licensing_private.backend_environment()='sandbox') RETURNING id INTO created_id;
 UPDATE licensing_private.requests SET result=created_id WHERE id=p_request;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(created_id,actor,'license_created',jsonb_build_object('owner',p_owner,'kind',p_kind,'status','pending','extra_unit_minor',unit));RETURN created_id;
END $function$;

CREATE OR REPLACE FUNCTION licensing.ingest_asaas_event(p_environment text, p_event jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 IF p_environment NOT IN ('sandbox','production') OR p_environment IS NULL OR jsonb_typeof(p_event)<>'object' OR p_event->>'id' IS NULL OR p_event->>'id' !~ '^evt_' OR p_event->>'event' IS NULL OR p_event->>'event' !~ '^(PAYMENT|SUBSCRIPTION|CHECKOUT)_[A-Z_]+$' THEN RAISE EXCEPTION 'INVALID_ASAAS_EVENT'; END IF;
 INSERT INTO licensing_private.asaas_inbox(environment,event_id,event_type,payload) VALUES(p_environment,p_event->>'id',p_event->>'event',p_event) ON CONFLICT(environment,event_id) DO NOTHING;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION licensing.claim_billing_event(p_environment text, p_event_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE processor licensing_private.billing_processors; job licensing_private.asaas_inbox; v_token uuid:=gen_random_uuid(); BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 IF p_environment IS NULL OR p_environment NOT IN ('sandbox','production') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT';END IF;
 INSERT INTO licensing_private.billing_processors(environment) VALUES(p_environment) ON CONFLICT DO NOTHING;
 SELECT * INTO processor FROM licensing_private.billing_processors WHERE environment=p_environment FOR UPDATE;
 IF processor.token IS NOT NULL AND processor.lease_until>clock_timestamp() THEN RETURN NULL;END IF;
 SELECT * INTO job FROM licensing_private.asaas_inbox q WHERE q.environment=p_environment
 AND (p_event_id IS NULL OR q.event_id=p_event_id)
 AND ((q.status IN ('pending','failed') AND q.next_attempt_at<=clock_timestamp() AND q.attempts<8)
 OR (q.status='processing' AND (processor.lease_until IS NULL OR processor.lease_until<=clock_timestamp())))
 ORDER BY q.received_at,q.event_id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN UPDATE licensing_private.billing_processors SET token=NULL,lease_until=NULL WHERE environment=p_environment;RETURN NULL;END IF;
 UPDATE licensing_private.billing_processors SET token=v_token,lease_until=clock_timestamp()+interval '90 seconds' WHERE environment=p_environment;
 UPDATE licensing_private.asaas_inbox SET status='processing',attempts=attempts+1,lease_token=v_token,error_code=NULL WHERE environment=p_environment AND event_id=job.event_id;
 RETURN jsonb_build_object('event_id',job.event_id,'event_type',job.event_type,'payload',job.payload,'lease',v_token,'attempt',job.attempts+1);
END $function$;

CREATE OR REPLACE FUNCTION licensing.finish_billing_event(p_environment text, p_event_id text, p_lease uuid, p_result text, p_code text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 PERFORM licensing_private.check_billing_lease(p_environment,p_event_id,p_lease);
 IF p_result IS NULL OR p_result NOT IN ('processed','failed','review') THEN RAISE EXCEPTION 'INVALID_JOB_RESULT';END IF;
 UPDATE licensing_private.asaas_inbox SET status=CASE WHEN p_result='failed' AND attempts>=8 THEN 'review' ELSE p_result END,
 processed_at=CASE WHEN p_result='processed' THEN now() ELSE NULL END,lease_token=NULL,
 error_code=left(p_code,100),next_attempt_at=clock_timestamp()+make_interval(secs=>LEAST(3600,30*power(2,LEAST(attempts-1,7)))::integer)
 WHERE environment=p_environment AND event_id=p_event_id;
 UPDATE licensing_private.billing_processors SET token=NULL,lease_until=NULL WHERE environment=p_environment AND token=p_lease;
END $function$;

CREATE OR REPLACE FUNCTION licensing.billing_context(p_environment text, p_subscription_id text, p_checkout_id text DEFAULT NULL::text, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE contract licensing_private.billing_contracts; req licensing_private.checkout_requests; lic licensing.licenses; BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 SELECT * INTO contract FROM licensing_private.billing_contracts WHERE environment=p_environment AND subscription_id=p_subscription_id;
 IF FOUND THEN SELECT * INTO req FROM licensing_private.checkout_requests WHERE id=contract.request_id;
 ELSE
  IF p_checkout_id IS NOT NULL THEN SELECT * INTO req FROM licensing_private.checkout_requests WHERE environment=p_environment AND provider_id=p_checkout_id;
  ELSIF p_reference IS NOT NULL THEN SELECT * INTO req FROM licensing_private.checkout_requests WHERE environment=p_environment AND license_id::text||':'||id::text=p_reference;
  ELSE RETURN NULL;END IF;
 END IF;
 IF req.id IS NULL OR req.provider_id IS NULL OR (contract.subscription_id IS NULL AND req.state NOT IN ('ready','expired','uncertain','cancelled')) THEN RETURN NULL;END IF;
 SELECT * INTO lic FROM licensing.licenses WHERE id=req.license_id;
 RETURN jsonb_build_object('request_id',req.id,'license_id',req.license_id,'checkout_id',req.provider_id,
 'reference',req.license_id::text||':'||req.id::text,'amount_minor',req.amount_minor,'period',req.period,
 'customer_id',contract.customer_id,'bound',contract.subscription_id IS NOT NULL,'test_mode',lic.test_mode);
END $function$;

CREATE OR REPLACE FUNCTION licensing.billing_payment_context(p_environment text, p_subscription_id text, p_checkout_id text, p_reference text, p_due date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE ctx jsonb; price bigint; current_amount bigint; BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 ctx:=licensing.billing_context(p_environment,p_subscription_id,p_checkout_id,p_reference);IF ctx IS NULL THEN RETURN NULL;END IF;
 SELECT amount_minor INTO price FROM licensing_private.billing_price_versions WHERE environment=p_environment AND subscription_id=p_subscription_id AND effective_on<=p_due ORDER BY effective_on DESC LIMIT 1;
 SELECT amount_minor INTO current_amount FROM licensing_private.billing_contracts WHERE environment=p_environment AND subscription_id=p_subscription_id;
 RETURN ctx||jsonb_build_object('amount_minor',COALESCE(price,(ctx->>'amount_minor')::bigint),'subscription_amount_minor',COALESCE(current_amount,(ctx->>'amount_minor')::bigint));
END $function$;

CREATE OR REPLACE FUNCTION licensing.apply_canonical_payment(p_environment text, p_event_id text, p_lease uuid, p_request uuid, p_payment jsonb, p_subscription jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
<<canonical>>
DECLARE req licensing_private.checkout_requests; lic licensing.licenses; old licensing.provider_payments;
 contract licensing_private.billing_contracts; control licensing_private.billing_control; price licensing_private.billing_price_versions;
 payment_id text:=p_payment->>'id'; subscription_id text:=p_payment->>'subscription'; customer_id text:=p_payment->>'customer';
 amount_minor bigint:=(p_payment->>'amount_minor')::bigint; due_on date:=(p_payment->>'due_on')::date; paid_on date:=(p_payment->>'paid_on')::date;
 payment_status text:=p_payment->>'status'; eligible boolean; has_refund boolean:=COALESCE((p_payment->>'has_refund')::boolean,false);
 until_at timestamptz; entitlement_until timestamptz; changed boolean; managed boolean; new_status text; active_extras integer; current_price licensing_private.billing_price_versions;
 BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 PERFORM licensing_private.check_billing_lease(p_environment,p_event_id,p_lease);
 SELECT * INTO req FROM licensing_private.checkout_requests WHERE id=p_request AND environment=p_environment;
 IF NOT FOUND OR req.provider_id IS NULL THEN RAISE EXCEPTION 'UNKNOWN_BILLING_REQUEST';END IF;
 SELECT * INTO lic FROM licensing.licenses WHERE id=req.license_id FOR UPDATE;
 IF (p_environment='sandbox') IS DISTINCT FROM lic.test_mode THEN RAISE EXCEPTION 'BILLING_ENVIRONMENT_MISMATCH';END IF;
 SELECT * INTO price FROM licensing_private.billing_price_versions WHERE environment=p_environment AND billing_price_versions.subscription_id=canonical.subscription_id AND effective_on<=due_on ORDER BY effective_on DESC LIMIT 1;
 IF payment_id IS NULL OR payment_id !~ '^[a-zA-Z0-9_-]{1,200}$' OR subscription_id IS NULL OR subscription_id !~ '^[a-zA-Z0-9_-]{1,200}$' OR customer_id IS NULL OR customer_id !~ '^[a-zA-Z0-9_-]{1,200}$' OR amount_minor IS DISTINCT FROM COALESCE(price.amount_minor,req.amount_minor) OR due_on IS NULL OR payment_status IS NULL OR payment_status !~ '^[A-Z_]{1,80}$' THEN RAISE EXCEPTION 'INVALID_CANONICAL_PAYMENT';END IF;
 SELECT * INTO contract FROM licensing_private.billing_contracts WHERE environment=p_environment AND billing_contracts.subscription_id=canonical.subscription_id;
 IF FOUND AND (contract.request_id<>req.id OR contract.customer_id<>customer_id OR contract.period<>req.period) THEN RAISE EXCEPTION 'BILLING_CONTRACT_CONFLICT';END IF;
 IF p_subscription IS NOT NULL THEN
  IF p_subscription->>'id' IS DISTINCT FROM subscription_id OR p_subscription->>'customer' IS DISTINCT FROM customer_id
  OR (p_subscription->>'amount_minor')::bigint IS DISTINCT FROM COALESCE(contract.amount_minor,req.amount_minor)
  OR p_subscription->>'cycle' IS DISTINCT FROM (CASE WHEN req.period='monthly' THEN 'MONTHLY' ELSE 'YEARLY' END) THEN RAISE EXCEPTION 'INVALID_CANONICAL_SUBSCRIPTION';END IF;
  IF p_subscription->>'checkout_id' IS NOT NULL THEN
   IF p_subscription->>'checkout_id'<>req.provider_id THEN RAISE EXCEPTION 'CHECKOUT_BINDING_MISMATCH';END IF;
  ELSIF p_subscription->>'reference' IS DISTINCT FROM req.license_id::text||':'||req.id::text THEN RAISE EXCEPTION 'REFERENCE_BINDING_MISMATCH';END IF;
 ELSE
  IF contract.subscription_id IS NULL OR payment_status IN ('RECEIVED','CONFIRMED','DUNNING_RECEIVED') THEN RAISE EXCEPTION 'SUBSCRIPTION_VERIFICATION_REQUIRED';END IF;
 END IF;
 IF p_payment->>'checkout_id' IS NOT NULL AND p_payment->>'checkout_id'<>req.provider_id THEN RAISE EXCEPTION 'CHECKOUT_BINDING_MISMATCH';END IF;
 INSERT INTO licensing_private.billing_contracts(environment,subscription_id,license_id,request_id,customer_id,amount_minor,period)
 VALUES(p_environment,subscription_id,lic.id,req.id,customer_id,amount_minor,req.period) ON CONFLICT DO NOTHING;
 SELECT * INTO contract FROM licensing_private.billing_contracts WHERE environment=p_environment AND billing_contracts.subscription_id=canonical.subscription_id;
 IF contract.request_id<>req.id THEN RAISE EXCEPTION 'BILLING_CONTRACT_CONFLICT';END IF;
 SELECT * INTO old FROM licensing.provider_payments WHERE environment=p_environment AND provider_payments.payment_id=canonical.payment_id FOR UPDATE;
 IF FOUND AND (old.license_id<>lic.id OR old.subscription_id<>subscription_id OR old.customer_id<>customer_id) THEN RAISE EXCEPTION 'PAYMENT_BINDING_CONFLICT';END IF;
 eligible:=payment_status IN ('RECEIVED','CONFIRMED','DUNNING_RECEIVED') AND NOT has_refund AND NOT COALESCE((p_payment->>'deleted')::boolean,false);
 IF eligible AND paid_on IS NULL THEN RAISE EXCEPTION 'PAID_DATE_REQUIRED';END IF;
 until_at:=((due_on+CASE WHEN req.period='monthly' THEN interval '1 month' ELSE interval '1 year' END)::timestamp AT TIME ZONE 'America/Sao_Paulo');
 changed:=old.payment_id IS NULL OR (old.status,old.amount_minor,old.due_on,old.paid_on,old.eligible,old.has_refund) IS DISTINCT FROM (payment_status,amount_minor,due_on,paid_on,eligible,has_refund);
 IF changed THEN
  INSERT INTO licensing.provider_payments(environment,payment_id,license_id,subscription_id,customer_id,amount_minor,status,due_on,paid_on,coverage_until,eligible,has_refund,revision)
  VALUES(p_environment,payment_id,lic.id,subscription_id,customer_id,amount_minor,payment_status,due_on,paid_on,until_at,eligible,has_refund,COALESCE(old.revision,0)+1)
  ON CONFLICT(environment,payment_id) DO UPDATE SET status=EXCLUDED.status,amount_minor=EXCLUDED.amount_minor,due_on=EXCLUDED.due_on,paid_on=EXCLUDED.paid_on,coverage_until=EXCLUDED.coverage_until,eligible=EXCLUDED.eligible,has_refund=EXCLUDED.has_refund,revision=EXCLUDED.revision,verified_at=now();
  INSERT INTO licensing.provider_audit(license_id,environment,event_id,action,details) VALUES(lic.id,p_environment,p_event_id,'payment_verified',jsonb_build_object('payment_id',payment_id,'revision',COALESCE(old.revision,0)+1,'before_status',old.status,'status',payment_status,'eligible',eligible,'amount_minor',amount_minor));
 END IF;
 INSERT INTO licensing_private.billing_control(license_id,environment) VALUES(lic.id,p_environment) ON CONFLICT DO NOTHING;
 SELECT * INTO control FROM licensing_private.billing_control WHERE license_id=lic.id FOR UPDATE;
 IF control.environment<>p_environment THEN RAISE EXCEPTION 'BILLING_ENVIRONMENT_MISMATCH';END IF;
 managed:=NOT lic.complimentary AND (lic.status IN ('pending','reactivation_requested') OR (lic.status='active' AND control.last_revision=lic.billing_revision)) AND (lic.billing_checkout_id IS NULL OR lic.billing_checkout_id=req.id) AND (lic.activation_required_after IS NULL OR req.created_at>=lic.activation_required_after);
 IF managed THEN
  SELECT * INTO current_price FROM licensing_private.billing_price_versions WHERE environment=p_environment AND billing_price_versions.subscription_id=canonical.subscription_id ORDER BY effective_on DESC LIMIT 1;
  SELECT LEAST(COALESCE(max(v.extras),0),current_price.extras) INTO active_extras FROM licensing.provider_payments p
  JOIN LATERAL(SELECT v1.extras FROM licensing_private.billing_price_versions v1 WHERE v1.environment=p.environment AND v1.subscription_id=p.subscription_id AND v1.effective_on<=p.due_on ORDER BY v1.effective_on DESC LIMIT 1)v ON true
  WHERE p.license_id=lic.id AND p.environment=p_environment AND (lic.billing_checkout_id IS NULL OR EXISTS(SELECT 1 FROM licensing_private.billing_contracts b WHERE b.environment=p.environment AND b.subscription_id=p.subscription_id AND b.request_id=lic.billing_checkout_id)) AND p.eligible AND (p.due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')<=clock_timestamp() AND p.coverage_until>clock_timestamp();
  IF lic.extras<>active_extras THEN
   UPDATE licensing.licenses SET extras=active_extras,amount_minor=contract.amount_minor,extra_unit_minor=COALESCE(current_price.unit_minor,extra_unit_minor),updated_at=now() WHERE id=lic.id RETURNING * INTO lic;
   UPDATE licensing_private.billing_control SET last_revision=lic.billing_revision WHERE license_id=lic.id;
   INSERT INTO licensing.provider_audit(license_id,environment,event_id,action,details) VALUES(lic.id,p_environment,p_event_id,'extras_reconciled',jsonb_build_object('extras',active_extras,'change_id',current_price.change_id));
  END IF;
  UPDATE licensing_private.subscription_changes SET state='done',updated_at=now() WHERE license_id=lic.id AND action='extras' AND state='scheduled' AND target_extras<=active_extras AND effective_on<=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
  WITH RECURSIVE coverage(until_at) AS (
   SELECT p.coverage_until FROM licensing.provider_payments p WHERE p.license_id=lic.id AND p.environment=p_environment AND (lic.billing_checkout_id IS NULL OR EXISTS(SELECT 1 FROM licensing_private.billing_contracts b WHERE b.environment=p.environment AND b.subscription_id=p.subscription_id AND b.request_id=lic.billing_checkout_id)) AND p.eligible
   AND (p.due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')<=clock_timestamp() AND p.coverage_until>clock_timestamp()
   UNION
   SELECT p.coverage_until FROM coverage c JOIN licensing.provider_payments p ON p.license_id=lic.id AND p.environment=p_environment AND (lic.billing_checkout_id IS NULL OR EXISTS(SELECT 1 FROM licensing_private.billing_contracts b WHERE b.environment=p.environment AND b.subscription_id=p.subscription_id AND b.request_id=lic.billing_checkout_id)) AND p.eligible
   AND (p.due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')<=c.until_at AND p.coverage_until>c.until_at
  ) SELECT max(c.until_at) INTO entitlement_until FROM coverage c;
  new_status:=CASE WHEN entitlement_until>clock_timestamp() THEN 'active' WHEN lic.status='reactivation_requested' THEN 'reactivation_requested' ELSE 'pending' END;
  IF (lic.status,lic.valid_until) IS DISTINCT FROM (new_status,entitlement_until) THEN
   UPDATE licensing.licenses SET status=new_status,valid_until=entitlement_until,updated_at=now() WHERE id=lic.id RETURNING * INTO lic;
   UPDATE licensing_private.billing_control SET last_revision=lic.billing_revision WHERE license_id=lic.id;
   INSERT INTO licensing.provider_audit(license_id,environment,event_id,action,details) VALUES(lic.id,p_environment,p_event_id,'license_reconciled',jsonb_build_object('status',lic.status,'valid_until',lic.valid_until,'source','Asaas'));
  END IF;
 END IF;
 IF eligible AND (due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')>clock_timestamp() THEN
  INSERT INTO licensing_private.asaas_inbox(environment,event_id,event_type,payload,next_attempt_at)
  VALUES(p_environment,'evt_coverage_'||md5(p_environment||payment_id||due_on::text),'PAYMENT_RECHECK',jsonb_build_object('payment',jsonb_build_object('id',payment_id)),due_on::timestamp AT TIME ZONE 'America/Sao_Paulo') ON CONFLICT DO NOTHING;
 END IF;
 PERFORM licensing.finish_billing_event(p_environment,p_event_id,p_lease,'processed',NULL);
 RETURN jsonb_build_object('payment_id',payment_id,'changed',changed,'license_status',lic.status,'valid_until',lic.valid_until,'managed',managed);
END $function$;

CREATE OR REPLACE FUNCTION licensing.claim_owner_payment_check(p_actor uuid, p_license uuid, p_environment text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE l licensing.licenses; r licensing_private.checkout_requests; claimed uuid; sub text;BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 SELECT * INTO l FROM licensing.licenses WHERE id=p_license;
 IF NOT FOUND OR l.owner_id IS DISTINCT FROM p_actor OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_actor AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 IF p_environment IS NULL OR p_environment NOT IN ('sandbox','production') OR (p_environment='sandbox') IS DISTINCT FROM l.test_mode THEN RAISE EXCEPTION 'BILLING_ENVIRONMENT_MISMATCH';END IF;
 SELECT * INTO r FROM licensing_private.checkout_requests WHERE license_id=l.id AND environment=p_environment AND provider_id IS NOT NULL AND (l.billing_checkout_id IS NULL OR id=l.billing_checkout_id) ORDER BY created_at DESC LIMIT 1;
 IF NOT FOUND THEN RAISE EXCEPTION 'CHECKOUT_NOT_FOUND';END IF;
 IF (SELECT count(*) FROM licensing_private.billing_contracts WHERE environment=p_environment AND request_id=r.id)>1 THEN RAISE EXCEPTION 'BILLING_CONTRACT_REVIEW';END IF;
 SELECT subscription_id INTO sub FROM licensing_private.billing_contracts WHERE environment=p_environment AND request_id=r.id;
 INSERT INTO licensing_private.payment_check_limits(user_id,checked_at) VALUES(p_actor,clock_timestamp()) ON CONFLICT(user_id) DO UPDATE SET checked_at=EXCLUDED.checked_at WHERE payment_check_limits.checked_at<clock_timestamp()-interval '10 seconds' RETURNING user_id INTO claimed;
 IF claimed IS NULL THEN RAISE EXCEPTION 'PAYMENT_CHECK_RATE_LIMIT';END IF;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(l.id,p_actor,'payment_check_requested',jsonb_build_object('request_id',r.id,'environment',p_environment));
 RETURN jsonb_build_object('request_id',r.id,'provider_id',r.provider_id,'subscription_id',sub,'checkout_created_at',r.created_at);
END $function$;

CREATE OR REPLACE FUNCTION licensing.claim_subscription_change(p_environment text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE processor licensing_private.billing_processors; job licensing_private.subscription_changes; b licensing_private.billing_contracts; v_token uuid:=gen_random_uuid(); BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 IF p_environment IS NULL OR p_environment NOT IN ('sandbox','production') THEN RAISE EXCEPTION 'INVALID_ENVIRONMENT';END IF;
 INSERT INTO licensing_private.billing_processors(environment) VALUES(p_environment) ON CONFLICT DO NOTHING;
 SELECT * INTO processor FROM licensing_private.billing_processors WHERE environment=p_environment FOR UPDATE;
 IF processor.token IS NOT NULL AND processor.lease_until>clock_timestamp() THEN RETURN NULL;END IF;
 SELECT * INTO job FROM licensing_private.subscription_changes q WHERE environment=p_environment AND
 ((state IN ('pending','failed') AND next_attempt_at<=clock_timestamp() AND attempts<8) OR state='processing')
 ORDER BY CASE WHEN action='suspend' THEN 0 ELSE 1 END,created_at FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL;END IF;
 SELECT * INTO b FROM licensing_private.billing_contracts WHERE environment=p_environment AND subscription_id=job.subscription_id;
 UPDATE licensing_private.billing_processors SET token=v_token,lease_until=clock_timestamp()+interval '90 seconds' WHERE environment=p_environment;
 UPDATE licensing_private.subscription_changes SET state='processing',attempts=attempts+1,lease_token=v_token,updated_at=now() WHERE id=job.id;
 RETURN to_jsonb(job)||jsonb_build_object('lease',v_token,'customer_id',b.customer_id,'current_minor',b.amount_minor,'period',b.period);
END $function$;

CREATE OR REPLACE FUNCTION licensing.checkout_terminal_event(p_environment text, p_checkout text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ DECLARE job licensing_private.subscription_changes;BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend(p_environment,'billing');
 SELECT * INTO job FROM licensing_private.subscription_changes WHERE environment=p_environment AND subscription_id=p_checkout AND action='checkout_cancel' AND state IN ('pending','processing','failed','review') FOR UPDATE;
 IF NOT FOUND THEN RETURN;END IF;
 UPDATE licensing_private.checkout_requests SET state='cancelled',updated_at=now() WHERE id=job.checkout_request_id;
 UPDATE licensing_private.subscription_changes SET state='done',lease_token=NULL,error_code=NULL,updated_at=now() WHERE id=job.id;
 UPDATE licensing_private.billing_processors SET token=NULL,lease_until=NULL WHERE environment=p_environment AND token=job.lease_token;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(job.license_id,job.actor_id,'checkout_revoked',jsonb_build_object('request_id',job.checkout_request_id,'source','authenticated_terminal_event'));
END $function$;

CREATE OR REPLACE FUNCTION licensing.claim_checkout(p_actor uuid, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE req licensing_private.checkout_requests; lic licensing.licenses; BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend((SELECT environment FROM licensing_private.checkout_requests WHERE id=p_request AND actor_id=p_actor),'billing'); PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing_private.checkout_requests WHERE id=p_request AND actor_id=p_actor));
 SELECT * INTO req FROM licensing_private.checkout_requests WHERE id=p_request;
 IF NOT FOUND OR req.actor_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
 -- Mesma ordem de locks das ações do proprietário: primeiro licença, depois reserva.
 SELECT * INTO lic FROM licensing.licenses WHERE id=req.license_id FOR UPDATE;
 SELECT * INTO req FROM licensing_private.checkout_requests WHERE id=p_request FOR UPDATE;
 IF req.state<>'reserved' THEN RETURN NULL; END IF;
 IF req.created_at<now()-interval '5 minutes' OR lic.owner_id IS DISTINCT FROM p_actor OR lic.complimentary OR lic.status NOT IN ('pending','reactivation_requested') OR lic.amount_minor<>req.amount_minor OR lic.period<>req.period THEN
  UPDATE licensing_private.checkout_requests SET state='failed',updated_at=now() WHERE id=p_request; RETURN NULL;
 END IF;
 UPDATE licensing_private.checkout_requests SET state='creating',claimed_at=now(),updated_at=now() WHERE id=p_request;
 RETURN jsonb_build_object('license_id',req.license_id,'request_id',req.id,'environment',req.environment,'label',req.label,'period',req.period,'amount_minor',req.amount_minor);
END $function$;

CREATE OR REPLACE FUNCTION licensing.finish_checkout(p_actor uuid, p_request uuid, p_provider_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE req licensing_private.checkout_requests; lic licensing.licenses; BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend((SELECT environment FROM licensing_private.checkout_requests WHERE id=p_request AND actor_id=p_actor),'billing'); PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing_private.checkout_requests WHERE id=p_request AND actor_id=p_actor));
 IF p_provider_id IS NULL OR p_provider_id !~ '^[a-zA-Z0-9_-]{1,200}$' THEN RAISE EXCEPTION 'INVALID_PROVIDER_ID'; END IF;
 SELECT * INTO req FROM licensing_private.checkout_requests WHERE id=p_request;
 IF NOT FOUND OR req.actor_id IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'REQUEST_NOT_FOUND'; END IF;
 SELECT * INTO lic FROM licensing.licenses WHERE id=req.license_id FOR UPDATE;
 SELECT * INTO req FROM licensing_private.checkout_requests WHERE id=p_request FOR UPDATE;
 IF req.state='ready' AND req.provider_id=p_provider_id THEN RETURN licensing_private.checkout_view(req); END IF;
 IF req.state NOT IN ('creating','uncertain') OR req.provider_id IS NOT NULL THEN RAISE EXCEPTION 'CHECKOUT_STATE_CONFLICT'; END IF;
 UPDATE licensing_private.checkout_requests SET provider_id=p_provider_id,
 state=CASE WHEN lic.owner_id=p_actor AND lic.status IN ('pending','reactivation_requested') AND NOT lic.complimentary AND lic.amount_minor=req.amount_minor AND lic.period=req.period AND (lic.billing_checkout_id IS NULL OR lic.billing_checkout_id=req.id) AND (lic.activation_required_after IS NULL OR req.created_at>=lic.activation_required_after) THEN 'ready' ELSE 'uncertain' END,
 updated_at=now() WHERE id=p_request RETURNING * INTO req;
 RETURN licensing_private.checkout_view(req);
END $function$;

CREATE OR REPLACE FUNCTION licensing.prepare_subscription_change(p_id uuid, p_lease uuid, p_date date)
 RETURNS date
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ DECLARE job licensing_private.subscription_changes; BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend((SELECT environment FROM licensing_private.subscription_changes WHERE id=p_id),'billing'); PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing_private.subscription_changes WHERE id=p_id));
 PERFORM licensing_private.check_subscription_lease(p_id,p_lease);SELECT * INTO job FROM licensing_private.subscription_changes WHERE id=p_id;
 IF job.action<>'extras' OR p_date IS NULL OR p_date<=(now() AT TIME ZONE 'America/Sao_Paulo')::date OR (job.effective_on IS NOT NULL AND job.effective_on<>p_date) THEN RAISE EXCEPTION 'PROVIDER_EFFECTIVE_DATE_REVIEW';END IF;
 UPDATE licensing_private.subscription_changes SET effective_on=p_date WHERE id=p_id;RETURN p_date;
END $function$;

CREATE OR REPLACE FUNCTION licensing.finish_subscription_change(p_id uuid, p_lease uuid, p_result text, p_code text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE job licensing_private.subscription_changes; l licensing.licenses; managed boolean; BEGIN /* commercial_environment_gate_v1 */ PERFORM licensing_private.require_backend((SELECT environment FROM licensing_private.subscription_changes WHERE id=p_id),'billing'); PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing_private.subscription_changes WHERE id=p_id));
 PERFORM licensing_private.check_subscription_lease(p_id,p_lease);SELECT * INTO job FROM licensing_private.subscription_changes WHERE id=p_id;
 SELECT * INTO l FROM licensing.licenses WHERE id=job.license_id FOR UPDATE;
 IF p_result NOT IN ('done','failed','review') OR p_result IS NULL THEN RAISE EXCEPTION 'INVALID_JOB_RESULT';END IF;
 IF p_result='done' AND job.action='checkout_cancel' THEN UPDATE licensing_private.checkout_requests SET state='cancelled',updated_at=now() WHERE id=job.checkout_request_id;END IF;
 IF p_result='done' AND job.action='extras' THEN
  IF l.status<>'active' OR l.complimentary OR job.effective_on IS NULL THEN RAISE EXCEPTION 'EXTRAS_NOT_ALLOWED';END IF;
  IF EXISTS(SELECT 1 FROM licensing.provider_payments WHERE environment=job.environment AND subscription_id=job.subscription_id AND due_on>=job.effective_on AND amount_minor<>job.target_minor) THEN RAISE EXCEPTION 'PRICE_BOUNDARY_HAS_INVOICE';END IF;
  INSERT INTO licensing_private.billing_price_versions VALUES(job.environment,job.subscription_id,job.effective_on,job.target_minor,job.target_extras,job.unit_minor,job.id)
  ON CONFLICT(environment,subscription_id,effective_on) DO UPDATE SET amount_minor=EXCLUDED.amount_minor,extras=EXCLUDED.extras,unit_minor=EXCLUDED.unit_minor,change_id=EXCLUDED.change_id;
  UPDATE licensing_private.billing_contracts SET amount_minor=job.target_minor WHERE environment=job.environment AND subscription_id=job.subscription_id;
  IF job.target_extras<l.extras THEN
   managed:=EXISTS(SELECT 1 FROM licensing_private.billing_control WHERE license_id=l.id AND last_revision=l.billing_revision);
   UPDATE licensing.licenses SET extras=job.target_extras,amount_minor=job.target_minor,extra_unit_minor=job.unit_minor,updated_at=now() WHERE id=l.id RETURNING * INTO l;
   IF managed THEN UPDATE licensing_private.billing_control SET last_revision=l.billing_revision WHERE license_id=l.id;END IF;
  END IF;
 END IF;
 UPDATE licensing_private.subscription_changes SET state=CASE WHEN p_result='failed' AND attempts>=8 THEN 'review' WHEN p_result='done' AND job.action='extras' AND job.target_extras>l.extras THEN 'scheduled' ELSE p_result END,
 error_code=left(p_code,100),lease_token=NULL,updated_at=now(),next_attempt_at=clock_timestamp()+make_interval(secs=>LEAST(3600,30*power(2,LEAST(attempts-1,7)))::integer) WHERE id=p_id;
 UPDATE licensing_private.billing_processors SET token=NULL,lease_until=NULL WHERE environment=job.environment AND token=p_lease;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(job.license_id,COALESCE(job.actor_id,l.owner_id),'subscription_'||job.action||'_'||p_result,jsonb_build_object('change_id',p_id,'environment',job.environment,'effective_on',job.effective_on,'target_extras',job.target_extras,'target_minor',job.target_minor,'code',left(p_code,100)));
END $function$;
CREATE OR REPLACE FUNCTION licensing.admin_set_license(p_id uuid, p_action text, p_until timestamp with time zone, p_reason text, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid; before_row licensing.licenses; BEGIN PERFORM licensing_private.require_license_environment(p_id);
 actor:=licensing_private.require_admin();
 SELECT * INTO before_row FROM licensing.licenses WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LICENSE_NOT_FOUND'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason))<3 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('license_action',p_id,p_action,p_until,p_reason)) THEN RETURN; END IF;
 IF p_action='grant_free' THEN
  IF p_until IS NOT NULL AND p_until<=now() THEN RAISE EXCEPTION 'FUTURE_DATE_REQUIRED'; END IF;
  UPDATE licensing.licenses SET complimentary=true,valid_until=p_until,status='active',updated_at=now() WHERE id=p_id;
 ELSIF p_action='revoke_free' THEN
  UPDATE licensing.licenses SET complimentary=false,status='cancelled',updated_at=now() WHERE id=p_id;
 ELSIF p_action='cancel' THEN UPDATE licensing.licenses SET status='cancelled',updated_at=now() WHERE id=p_id;
 ELSIF p_action='activate_manual' THEN
  IF p_until IS NULL OR p_until<=now() THEN RAISE EXCEPTION 'FUTURE_DATE_REQUIRED'; END IF;
  UPDATE licensing.licenses SET complimentary=false,status='active',valid_until=p_until,updated_at=now() WHERE id=p_id;
 ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 INSERT INTO licensing.events(license_id,actor_id,action,details) SELECT p_id,actor,p_action,jsonb_build_object('reason',p_reason,'before',to_jsonb(before_row),'after',to_jsonb(l)) FROM licensing.licenses l WHERE id=p_id;
END $function$;

CREATE OR REPLACE FUNCTION licensing.admin_record_payment(p_license uuid, p_amount bigint, p_due date, p_paid date, p_method text, p_reference text, p_note text, p_request uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid; created_id uuid; BEGIN PERFORM licensing_private.require_license_environment(p_license);
 actor:=licensing_private.require_admin();
 PERFORM 1 FROM licensing.licenses WHERE id=p_license FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LICENSE_NOT_FOUND'; END IF;
 IF p_paid>CURRENT_DATE THEN RAISE EXCEPTION 'FUTURE_PAYMENT'; END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('payment',p_license,p_amount,p_due,p_paid,p_method,p_reference,p_note)) THEN SELECT r.result INTO created_id FROM licensing_private.requests r WHERE r.id=p_request;RETURN created_id; END IF;
 INSERT INTO licensing.payments(license_id,amount_minor,status,due_on,paid_on,method,reference,note,recorded_by)
 VALUES(p_license,p_amount,CASE WHEN p_paid IS NULL THEN 'pending' ELSE 'confirmed' END,p_due,p_paid,p_method,left(COALESCE(p_reference,''),200),left(COALESCE(p_note,''),2000),actor) RETURNING id INTO created_id;
 UPDATE licensing_private.requests r SET result=created_id WHERE r.id=p_request;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(p_license,actor,'payment_recorded',jsonb_build_object('payment',created_id,'amount_minor',p_amount,'manual',true));
 RETURN created_id;
END $function$;

CREATE OR REPLACE FUNCTION licensing.admin_void_payment(p_id uuid, p_reason text, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid; payment licensing.payments; BEGIN PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing.payments WHERE id=p_id));
 actor:=licensing_private.require_admin();
 SELECT * INTO payment FROM licensing.payments WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PAYMENT_NOT_FOUND'; END IF;
 IF p_reason IS NULL OR length(btrim(p_reason))<3 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('void',p_id,p_reason)) THEN RETURN; END IF;
 IF payment.status='void' THEN RAISE EXCEPTION 'PAYMENT_ALREADY_VOID'; END IF;
 UPDATE licensing.payments SET status='void',void_reason=p_reason WHERE id=p_id;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(payment.license_id,actor,'payment_voided',jsonb_build_object('payment',p_id,'reason',p_reason,'previous_status',payment.status));
END $function$;

CREATE OR REPLACE FUNCTION licensing.request_subscription_stop(p_license uuid, p_request uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ DECLARE l licensing.licenses;BEGIN PERFORM licensing_private.require_license_environment(p_license);
 SELECT * INTO l FROM licensing.licenses WHERE id=p_license FOR UPDATE;
 IF NOT FOUND OR (l.owner_id IS DISTINCT FROM auth.uid() AND NOT licensing.is_platform_admin()) THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 IF l.status<>'cancelled' AND NOT l.complimentary THEN RAISE EXCEPTION 'CANCEL_LICENSE_FIRST';END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('stop_subscription',p_license)) THEN RETURN;END IF;
 PERFORM licensing_private.queue_subscription_stop(p_license);PERFORM licensing_private.queue_checkout_revocations(p_license);
END $function$;

CREATE OR REPLACE FUNCTION licensing.admin_retry_subscription_change(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ BEGIN PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing_private.subscription_changes WHERE id=p_id));
 PERFORM licensing_private.require_admin();UPDATE licensing_private.subscription_changes SET state='pending',attempts=0,next_attempt_at=now(),error_code=NULL WHERE id=p_id AND state IN ('failed','review');
END $function$;
CREATE OR REPLACE FUNCTION licensing.is_active(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT licensing_private.license_live(p_id) AND EXISTS(SELECT 1 FROM licensing.licenses WHERE id=p_id AND (owner_id=auth.uid() OR licensing.is_platform_admin()))
$$;
CREATE OR REPLACE FUNCTION licensing.license_environment(p_license uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT licensing_private.license_environment(p_license) AND EXISTS(SELECT 1 FROM licensing.licenses WHERE id=p_license AND (owner_id=auth.uid() OR licensing.is_platform_admin()))
$$;
REVOKE ALL ON FUNCTION licensing.license_environment(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION licensing.license_environment(uuid) TO authenticated;
DROP POLICY IF EXISTS commercial_environment_read ON licensing.licenses;
CREATE POLICY commercial_environment_read ON licensing.licenses AS RESTRICTIVE FOR SELECT TO authenticated USING(licensing.license_environment(id));
DROP POLICY IF EXISTS commercial_environment_read ON licensing.payments;
CREATE POLICY commercial_environment_read ON licensing.payments AS RESTRICTIVE FOR SELECT TO authenticated USING(licensing.license_environment(license_id));
DROP POLICY IF EXISTS commercial_environment_read ON licensing.events;
CREATE POLICY commercial_environment_read ON licensing.events AS RESTRICTIVE FOR SELECT TO authenticated USING((license_id IS NULL AND licensing.is_platform_admin()) OR licensing.license_environment(license_id));
DROP POLICY IF EXISTS commercial_environment_read ON licensing.provider_payments;
CREATE POLICY commercial_environment_read ON licensing.provider_payments AS RESTRICTIVE FOR SELECT TO authenticated USING(licensing.license_environment(license_id));
DROP POLICY IF EXISTS commercial_environment_read ON licensing.provider_audit;
CREATE POLICY commercial_environment_read ON licensing.provider_audit AS RESTRICTIVE FOR SELECT TO authenticated USING(licensing.license_environment(license_id));
CREATE OR REPLACE FUNCTION licensing.mark_billing_test_event(p_event_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.require_backend('sandbox','billing');
 UPDATE licensing_private.asaas_inbox SET is_fixture=true WHERE environment='sandbox' AND event_id=p_event_id;
END $$;
CREATE OR REPLACE FUNCTION licensing.mark_checkout_uncertain(p_actor uuid,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.require_backend((SELECT environment FROM licensing_private.checkout_requests WHERE id=p_request AND actor_id=p_actor),'billing');
 PERFORM licensing_private.require_license_environment((SELECT license_id FROM licensing_private.checkout_requests WHERE id=p_request AND actor_id=p_actor));
 UPDATE licensing_private.checkout_requests SET state='uncertain',updated_at=now() WHERE id=p_request AND actor_id=p_actor AND state='creating';
END $$;
NOTIFY pgrst,'reload schema';
COMMIT;
