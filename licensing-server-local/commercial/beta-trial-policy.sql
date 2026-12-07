-- Additive release control. Installation alone keeps the current commercial mode.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS licensing_private.release_policy(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 mode text NOT NULL DEFAULT 'commercial' CHECK(mode IN ('beta','commercial')),
 version uuid NOT NULL DEFAULT gen_random_uuid(),beta_started_at timestamptz,commercial_started_at timestamptz,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp());
INSERT INTO licensing_private.release_policy(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS licensing_private.evaluation_access(
 license_id uuid PRIMARY KEY REFERENCES licensing.licenses(id),owner_id uuid NOT NULL REFERENCES auth.users(id),
 kind text NOT NULL CHECK(kind IN ('beta','trial')),started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz,revoked_at timestamptz,
 CHECK((kind='trial' AND expires_at IS NOT NULL) OR kind='beta'));
CREATE UNIQUE INDEX IF NOT EXISTS one_trial_per_owner ON licensing_private.evaluation_access(owner_id) WHERE kind='trial';
ALTER TABLE licensing_private.release_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE licensing_private.evaluation_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON licensing_private.release_policy,licensing_private.evaluation_access FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION licensing_private.require_commercial_billing() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM 1 FROM licensing_private.release_policy WHERE singleton AND mode='commercial' FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'BETA_NO_CHARGE';END IF;
END $$;
CREATE OR REPLACE FUNCTION licensing_private.evaluation_until(p_license uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN e.kind='beta' AND c.mode='beta' THEN 'infinity'::timestamptz WHEN e.kind='trial' THEN e.expires_at END
 FROM licensing_private.evaluation_access e CROSS JOIN licensing_private.release_policy c
 WHERE c.singleton AND e.license_id=p_license AND e.revoked_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM licensing.events WHERE license_id=p_license AND action='courtesy_replaced')
$$;
DO $$ BEGIN
 IF to_regprocedure('licensing_private.license_live_before_evaluation(uuid)') IS NULL THEN
  ALTER FUNCTION licensing_private.license_live(uuid) RENAME TO license_live_before_evaluation;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION licensing_private.license_live(p_license uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT licensing_private.license_live_before_evaluation(p_license) OR (
 licensing_private.license_environment(p_license) AND EXISTS(SELECT 1 FROM licensing_private.backend_configuration c WHERE c.singleton AND c.operational_enabled AND (c.environment<>'production' OR c.production_approved))
 AND licensing_private.evaluation_until(p_license)>now())
$$;
CREATE OR REPLACE FUNCTION licensing_private.access_until(p_license uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT greatest(CASE WHEN l.status='active' THEN COALESCE(l.valid_until,'infinity'::timestamptz) END,licensing_private.evaluation_until(l.id)) FROM licensing.licenses l WHERE l.id=p_license
$$;
CREATE OR REPLACE FUNCTION licensing.release_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.team_actor();
 RETURN (SELECT jsonb_build_object('mode',mode,'version',version,'commercial_started_at',commercial_started_at,'changed_at',changed_at,'server_now',now(),
 'trial_available',NOT EXISTS(SELECT 1 FROM licensing_private.evaluation_access WHERE owner_id=auth.uid() AND kind='trial')) FROM licensing_private.release_policy WHERE singleton);
END $$;
CREATE OR REPLACE FUNCTION licensing.admin_release_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.require_admin();RETURN licensing.release_status()||jsonb_build_object('pending_stops',(SELECT count(*) FROM licensing_private.subscription_changes WHERE action IN ('suspend','checkout_cancel') AND state NOT IN ('done','superseded')));
END $$;
CREATE OR REPLACE FUNCTION licensing.admin_set_release_mode(p_mode text,p_version uuid,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid;c licensing_private.release_policy;license_row record;BEGIN
 actor:=licensing_private.require_admin();
 SELECT * INTO c FROM licensing_private.release_policy WHERE singleton FOR UPDATE;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('release_mode',p_mode,p_version)) THEN RETURN;END IF;
 IF p_mode NOT IN ('beta','commercial') OR p_mode IS NULL THEN RAISE EXCEPTION 'INVALID_RELEASE_MODE';END IF;
 IF c.version IS DISTINCT FROM p_version THEN RAISE EXCEPTION 'RELEASE_VERSION_CHANGED';END IF;
 IF c.mode=p_mode THEN RETURN;END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.billing_processors WHERE token IS NOT NULL AND lease_until>clock_timestamp()) THEN RAISE EXCEPTION 'BILLING_PROCESSOR_BUSY';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.checkout_requests WHERE state='creating') THEN RAISE EXCEPTION 'BILLING_PROCESSOR_BUSY';END IF;
 IF p_mode='beta' THEN
  INSERT INTO licensing_private.evaluation_access(license_id,owner_id,kind)
  SELECT l.id,l.owner_id,'beta' FROM licensing.licenses l JOIN licensing_private.organizations o ON o.license_id=l.id
  WHERE licensing_private.license_environment(l.id) AND l.status<>'cancelled'
  AND NOT EXISTS(SELECT 1 FROM licensing.events WHERE license_id=l.id AND action='courtesy_replaced') ON CONFLICT DO NOTHING;
  FOR license_row IN SELECT id FROM licensing.licenses WHERE licensing_private.license_environment(id) LOOP
   PERFORM licensing_private.queue_subscription_stop(license_row.id);
   IF EXISTS(SELECT 1 FROM licensing_private.billing_contracts WHERE license_id=license_row.id) THEN
    UPDATE licensing.licenses SET cancel_at_period_end=true,updated_at=clock_timestamp() WHERE id=license_row.id AND status='active' AND NOT complimentary;
    UPDATE licensing_private.billing_control SET last_revision=(SELECT billing_revision FROM licensing.licenses WHERE id=license_row.id) WHERE license_id=license_row.id;
   END IF;
   -- Close uncompleted checkouts, without altering payments or paid coverage.
   INSERT INTO licensing_private.subscription_changes(license_id,environment,subscription_id,action,actor_id,checkout_request_id)
   SELECT r.license_id,r.environment,r.provider_id,'checkout_cancel',actor,r.id FROM licensing_private.checkout_requests r
   WHERE r.license_id=license_row.id AND r.provider_id IS NOT NULL AND r.state IN ('ready','uncertain','expired') AND NOT EXISTS(SELECT 1 FROM licensing_private.billing_contracts b WHERE b.request_id=r.id)
   ON CONFLICT(environment,subscription_id) WHERE state IN ('pending','processing','failed','review','scheduled') DO NOTHING;
   UPDATE licensing_private.checkout_requests SET state='cancelled',updated_at=now() WHERE license_id=license_row.id AND state='reserved';
  END LOOP;
 ELSE
  IF EXISTS(SELECT 1 FROM licensing_private.subscription_changes WHERE action IN ('suspend','checkout_cancel') AND state NOT IN ('done','superseded')) THEN RAISE EXCEPTION 'BILLING_STOP_REQUIRES_REVIEW';END IF;
  IF (SELECT count(*) FROM licensing.plan_prices WHERE amount_minor>0)<>4 THEN RAISE EXCEPTION 'PLAN_PRICE_NOT_CONFIGURED';END IF;
 END IF;
 UPDATE licensing_private.release_policy SET mode=p_mode,version=gen_random_uuid(),changed_at=clock_timestamp(),
 beta_started_at=CASE WHEN p_mode='beta' THEN clock_timestamp() ELSE beta_started_at END,
 commercial_started_at=CASE WHEN p_mode='commercial' THEN clock_timestamp() ELSE commercial_started_at END WHERE singleton;
 INSERT INTO licensing.events(actor_id,action,details) VALUES(actor,'release_mode_changed',jsonb_build_object('before',c.mode,'mode',p_mode,'no_automatic_resume',true));
END $$;

CREATE OR REPLACE FUNCTION licensing.create_evaluation_company(p_name text,p_kind text,p_trial boolean,p_request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
<<create_eval>>
DECLARE actor uuid;mode_name text;created uuid;org uuid;institution uuid;BEGIN
 actor:=licensing_private.team_actor();PERFORM licensing_private.require_backend(NULL,'access');
 SELECT mode INTO mode_name FROM licensing_private.release_policy WHERE singleton FOR SHARE;
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 2 AND 150 OR p_kind NOT IN ('farm','consultancy') OR p_kind IS NULL OR p_trial IS NULL THEN RAISE EXCEPTION 'INVALID_COMPANY_NAME';END IF;
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('evaluation_company',p_name,p_kind,p_trial)) THEN SELECT result INTO org FROM licensing_private.requests WHERE id=p_request;RETURN org;END IF;
 -- Serializes multiple requests by the same owner, including different request IDs.
 PERFORM 1 FROM auth.users WHERE id=actor FOR UPDATE;
 IF mode_name<>'beta' AND (NOT p_trial OR p_kind<>'farm') THEN RAISE EXCEPTION 'PAYMENT_REQUIRED';END IF;
 IF mode_name<>'beta' AND EXISTS(SELECT 1 FROM licensing_private.evaluation_access WHERE owner_id=actor AND kind='trial') THEN RAISE EXCEPTION 'TRIAL_ALREADY_USED';END IF;
 INSERT INTO licensing.licenses(owner_id,label,kind,period,status,amount_minor,test_mode) VALUES(actor,btrim(p_name),p_kind,'monthly','pending',0,licensing_private.backend_environment()='sandbox') RETURNING id INTO created;
 INSERT INTO licensing_private.evaluation_access(license_id,owner_id,kind,expires_at) VALUES(created,actor,CASE WHEN mode_name='beta' THEN 'beta' ELSE 'trial' END,CASE WHEN mode_name<>'beta' THEN clock_timestamp()+interval '15 days' END);
 org:=gen_random_uuid();
 IF p_kind='farm' THEN
  institution:=gen_random_uuid();
  INSERT INTO licensing_private.company_provisioning(transaction_id,actor_id,institution_id) VALUES(txid_current(),actor,institution);
  INSERT INTO public.institutions(id,name,created_by) VALUES(institution,btrim(p_name),actor);
  DELETE FROM licensing_private.company_provisioning WHERE institution_id=create_eval.institution;
 END IF;
 INSERT INTO licensing_private.organizations(id,license_id,name,kind,owner_id,operational_institution_id) VALUES(org,created,btrim(p_name),p_kind,actor,institution);
 IF institution IS NOT NULL THEN INSERT INTO licensing_private.operational_enrollments(institution_id,organization_id,enforce) VALUES(institution,org,true);END IF;
 UPDATE licensing_private.requests SET result=org WHERE id=p_request;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(created,actor,'evaluation_company_created',jsonb_build_object('organization',org,'kind',mode_name,'trial_days',CASE WHEN mode_name='beta' THEN NULL ELSE 15 END));
 RETURN org;
END $$;

-- Extend existing projections without removing their owner, tenant or session guards.
DO $$ DECLARE f text;old text;BEGIN
 f:=pg_get_functiondef('licensing.operational_plans()'::regprocedure);
 IF strpos(f,'evaluation_kind')=0 THEN
  old:='''valid_until'',l.valid_until';IF strpos(f,old)=0 THEN RAISE EXCEPTION 'PLAN_SOURCE_CHANGED';END IF;
  f:=replace(f,old,old||',''evaluation_kind'',(SELECT kind FROM licensing_private.evaluation_access WHERE license_id=l.id AND revoked_at IS NULL),''evaluation_until'',(SELECT expires_at FROM licensing_private.evaluation_access WHERE license_id=l.id AND revoked_at IS NULL),''release_mode'',(SELECT mode FROM licensing_private.release_policy WHERE singleton)');EXECUTE f;
 END IF;
 f:=pg_get_functiondef('licensing.operational_offline_authorization(uuid,uuid,text)'::regprocedure);
 IF strpos(f,'licensing_private.access_until')=0 THEN
  old:='(SELECT valid_until FROM licensing.licenses WHERE id=farm.license_id),(SELECT valid_until FROM licensing.licenses WHERE id=p_license)';
  IF strpos(f,old)=0 THEN RAISE EXCEPTION 'OFFLINE_SOURCE_CHANGED';END IF;
  EXECUTE replace(f,old,'licensing_private.access_until(farm.license_id),licensing_private.access_until(p_license)');
 END IF;
END $$;
-- Server-side enforcement also covers older APKs, Windows apps and direct API calls.
DO $$ DECLARE p record;f text;BEGIN
 FOR p IN SELECT proc.oid FROM pg_proc proc JOIN pg_namespace n ON n.oid=proc.pronamespace WHERE n.nspname='licensing' AND proc.proname IN ('start_purchase','reserve_checkout','claim_checkout','finish_checkout','request_extra_change','prepare_subscription_change','prepare_subscription_resume') LOOP
  f:=pg_get_functiondef(p.oid);IF strpos(f,'evaluation_billing_guard_v1')>0 THEN CONTINUE;END IF;
  EXECUTE regexp_replace(f,'\mBEGIN\M','BEGIN /* evaluation_billing_guard_v1 */ PERFORM licensing_private.require_commercial_billing();','i');
 END LOOP;
 f:=pg_get_functiondef('licensing.claim_subscription_change(text)'::regprocedure);
 IF strpos(f,'evaluation_stop_only_v1')=0 THEN
  IF strpos(f,'q WHERE environment=p_environment AND')=0 THEN RAISE EXCEPTION 'SUBSCRIPTION_CLAIM_SOURCE_CHANGED';END IF;
  f:=replace(f,'q WHERE environment=p_environment AND','q WHERE environment=p_environment AND /* evaluation_stop_only_v1 */ ((SELECT mode FROM licensing_private.release_policy WHERE singleton)=''commercial'' OR action IN (''suspend'',''checkout_cancel'')) AND');
  f:=replace(f,'''renewal_cutoff'',COALESCE(','''renewal_cutoff'',CASE WHEN (SELECT mode FROM licensing_private.release_policy WHERE singleton)=''beta'' THEN (clock_timestamp() AT TIME ZONE ''America/Sao_Paulo'')::date::text ELSE COALESCE(');
  f:=replace(f,')::text);',')::text END);');EXECUTE f;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION licensing_private.revoke_evaluation_on_cancel() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM NEW.status THEN UPDATE licensing_private.evaluation_access SET revoked_at=clock_timestamp() WHERE license_id=NEW.id AND revoked_at IS NULL;END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS revoke_evaluation_on_cancel ON licensing.licenses;
CREATE TRIGGER revoke_evaluation_on_cancel AFTER UPDATE ON licensing.licenses FOR EACH ROW EXECUTE FUNCTION licensing_private.revoke_evaluation_on_cancel();
REVOKE ALL ON FUNCTION licensing_private.license_live(uuid),licensing_private.require_commercial_billing(),licensing_private.evaluation_until(uuid),licensing_private.license_live_before_evaluation(uuid),licensing_private.access_until(uuid),licensing_private.revoke_evaluation_on_cancel(),licensing.release_status(),licensing.admin_release_status(),licensing.admin_set_release_mode(text,uuid,uuid),licensing.create_evaluation_company(text,text,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION licensing.release_status(),licensing.admin_release_status(),licensing.admin_set_release_mode(text,uuid,uuid),licensing.create_evaluation_company(text,text,boolean,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
