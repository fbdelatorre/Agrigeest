-- Pix pays one period at a time; it never impersonates a recurring card contract.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE licensing.licenses ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'CREDIT_CARD' CHECK(payment_method IN ('PIX','CREDIT_CARD'));
ALTER TABLE licensing_private.checkout_requests ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'CREDIT_CARD' CHECK(payment_method IN ('PIX','CREDIT_CARD'));
CREATE TABLE IF NOT EXISTS licensing_private.pix_receipts(
 environment text NOT NULL,payment_id text NOT NULL,request_id uuid NOT NULL REFERENCES licensing_private.checkout_requests(id),
 license_id uuid NOT NULL REFERENCES licensing.licenses(id),coverage_until timestamptz NOT NULL,
 PRIMARY KEY(environment,payment_id),UNIQUE(environment,request_id),
 FOREIGN KEY(environment,payment_id) REFERENCES licensing.provider_payments(environment,payment_id) DEFERRABLE INITIALLY DEFERRED);
ALTER TABLE licensing_private.pix_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON licensing_private.pix_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION licensing.select_payment_method(p_license uuid,p_method text,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l licensing.licenses;BEGIN
 PERFORM licensing_private.team_actor();PERFORM licensing_private.require_commercial_billing();
 SELECT * INTO l FROM licensing.licenses WHERE id=p_license AND owner_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED';END IF;PERFORM licensing_private.require_license_environment(l.id);
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('payment_method',p_license,p_method)) THEN RETURN;END IF;
 IF p_method NOT IN ('PIX','CREDIT_CARD') OR p_method IS NULL THEN RAISE EXCEPTION 'INVALID_PAYMENT_METHOD';END IF;
 IF l.status NOT IN ('pending','reactivation_requested') OR l.complimentary OR EXISTS(SELECT 1 FROM licensing_private.billing_contracts WHERE license_id=l.id) THEN RAISE EXCEPTION 'PAYMENT_METHOD_LOCKED';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.checkout_requests WHERE license_id=l.id AND state IN ('reserved','creating','ready','uncertain')) THEN
  IF l.payment_method=p_method THEN RETURN;END IF;RAISE EXCEPTION 'CHECKOUT_ALREADY_PENDING';
 END IF;
 UPDATE licensing.licenses SET payment_method=p_method,updated_at=clock_timestamp() WHERE id=l.id;
END $$;
CREATE OR REPLACE FUNCTION licensing.start_company_purchase(p_organization uuid,p_period text,p_extras integer,p_expected_minor bigint,p_method text,p_request uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o licensing_private.organizations;l licensing.licenses;q jsonb;created uuid;BEGIN
 PERFORM licensing_private.team_actor();PERFORM licensing_private.require_commercial_billing();PERFORM licensing_private.require_backend(NULL,'billing');
 SELECT * INTO o FROM licensing_private.organizations WHERE id=p_organization AND owner_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED';END IF;
 SELECT * INTO l FROM licensing.licenses WHERE id=o.license_id FOR UPDATE;PERFORM licensing_private.require_license_environment(l.id);
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('company_purchase',p_organization,p_period,p_extras,p_expected_minor,p_method)) THEN SELECT result INTO created FROM licensing_private.requests WHERE id=p_request;RETURN created;END IF;
 IF p_method NOT IN ('PIX','CREDIT_CARD') OR p_method IS NULL THEN RAISE EXCEPTION 'INVALID_PAYMENT_METHOD';END IF;
 IF NOT EXISTS(SELECT 1 FROM licensing_private.evaluation_access WHERE license_id=l.id) AND l.payment_method<>'PIX' THEN RAISE EXCEPTION 'USE_EXISTING_RENEWAL';END IF;
 IF l.complimentary OR EXISTS(SELECT 1 FROM licensing_private.billing_contracts WHERE license_id=l.id) THEN RAISE EXCEPTION 'USE_EXISTING_RENEWAL';END IF;
 IF l.payment_method='PIX' AND l.status='active' AND l.valid_until>clock_timestamp() THEN RAISE EXCEPTION 'PAID_PERIOD_STILL_ACTIVE';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.checkout_requests WHERE license_id=l.id AND state IN ('reserved','creating','ready','uncertain') AND id IS DISTINCT FROM l.billing_checkout_id) THEN RAISE EXCEPTION 'CHECKOUT_ALREADY_PENDING';END IF;
 q:=licensing.quote_plan(l.kind,p_period,p_extras);IF (q->>'amount_minor')::bigint IS DISTINCT FROM p_expected_minor THEN RAISE EXCEPTION 'EXTRA_QUOTE_CHANGED';END IF;
 IF 1+licensing_private.team_used(o.id)>4+p_extras THEN RAISE EXCEPTION 'TEAM_CAPACITY_IN_USE';END IF;
 IF licensing_private.evaluation_until(l.id)>now() AND p_extras<>l.extras THEN RAISE EXCEPTION 'EVALUATION_EXTRAS_AFTER_PAYMENT';END IF;
 IF (SELECT count(*) FROM licensing_private.devices WHERE license_id=l.id AND revoked_at IS NULL)>(CASE WHEN l.kind='farm' THEN 6 ELSE 5 END)+2*p_extras THEN RAISE EXCEPTION 'DEVICE_CAPACITY_IN_USE';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.checkout_requests WHERE license_id=l.id AND state IN ('reserved','creating','ready','uncertain')) THEN
  IF (l.period,l.extras,l.amount_minor,l.payment_method) IS DISTINCT FROM (p_period,p_extras,p_expected_minor,p_method) THEN RAISE EXCEPTION 'CHECKOUT_ALREADY_PENDING';END IF;
 ELSE
  UPDATE licensing.licenses SET status='pending',period=p_period,extras=p_extras,amount_minor=p_expected_minor,extra_unit_minor=CASE WHEN p_extras>0 THEN (q->>'unit_minor')::bigint END,payment_method=p_method,cancel_at_period_end=false,billing_checkout_id=NULL,activation_required_after=clock_timestamp(),updated_at=clock_timestamp() WHERE id=l.id;
 END IF;
 UPDATE licensing_private.requests SET result=l.id WHERE id=p_request;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(l.id,auth.uid(),'company_purchase_started',q||jsonb_build_object('payment_method',p_method,'same_company',true));
 RETURN l.id;
END $$;
CREATE OR REPLACE FUNCTION licensing.owner_company_purchase_choices() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.team_actor();
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id,'license_id',l.id,'name',o.name,'kind',o.kind,'period',l.period,'extras',l.extras,'active',licensing_private.license_live(l.id),'paid_until',l.valid_until,'payment_method',l.payment_method)) FROM licensing_private.organizations o JOIN licensing.licenses l ON l.id=o.license_id
 WHERE o.owner_id=auth.uid() AND licensing_private.license_environment(l.id) AND NOT l.complimentary
 AND (EXISTS(SELECT 1 FROM licensing_private.evaluation_access WHERE license_id=l.id) OR l.payment_method='PIX')
 AND NOT EXISTS(SELECT 1 FROM licensing_private.billing_contracts WHERE license_id=l.id)),'[]');
END $$;

-- Preserve installed guards and take the method from the server-owned license.
DO $$ DECLARE f text;old text;BEGIN
 f:=pg_get_functiondef('licensing_private.reserve_checkout_before_pilot_billing(uuid,uuid,text)'::regprocedure);
 IF strpos(f,'evaluation_method_snapshot_v1')=0 THEN
  old:='RETURN licensing_private.checkout_view(req);';
  IF strpos(f,old)=0 THEN RAISE EXCEPTION 'CHECKOUT_RESERVE_SOURCE_CHANGED';END IF;
  f:=replace(f,old,'/* evaluation_method_snapshot_v1 */ UPDATE licensing_private.checkout_requests SET payment_method=lic.payment_method WHERE id=req.id AND state=''reserved''; RETURN licensing_private.checkout_view(req);');EXECUTE f;
 END IF;
 f:=pg_get_functiondef('licensing.claim_checkout(uuid,uuid)'::regprocedure);
 IF strpos(f,'''payment_method'',req.payment_method')=0 THEN
  old:='''amount_minor'',req.amount_minor';IF strpos(f,old)=0 THEN RAISE EXCEPTION 'CHECKOUT_CLAIM_SOURCE_CHANGED';END IF;
  EXECUTE replace(f,old,old||',''payment_method'',req.payment_method');
 END IF;
END $$;
DO $$ BEGIN
 IF to_regprocedure('licensing_private.billing_payment_context_before_pix(text,text,text,text,date)') IS NULL THEN
  ALTER FUNCTION licensing.billing_payment_context(text,text,text,text,date) RENAME TO billing_payment_context_before_pix;
  ALTER FUNCTION licensing.billing_payment_context_before_pix(text,text,text,text,date) SET SCHEMA licensing_private;
 END IF;
 IF to_regprocedure('licensing_private.apply_canonical_payment_before_pix(text,text,uuid,uuid,jsonb,jsonb)') IS NULL THEN
  ALTER FUNCTION licensing.apply_canonical_payment(text,text,uuid,uuid,jsonb,jsonb) RENAME TO apply_canonical_payment_before_pix;
  ALTER FUNCTION licensing.apply_canonical_payment_before_pix(text,text,uuid,uuid,jsonb,jsonb) SET SCHEMA licensing_private;
 END IF;
 IF to_regprocedure('licensing_private.paid_company_ready_before_pix(uuid)') IS NULL THEN ALTER FUNCTION licensing_private.paid_company_ready(uuid) RENAME TO paid_company_ready_before_pix;END IF;
 IF to_regprocedure('licensing_private.current_paid_period_before_pix(uuid)') IS NULL THEN ALTER FUNCTION licensing_private.current_paid_period(uuid) RENAME TO current_paid_period_before_pix;END IF;
 IF to_regprocedure('licensing_private.owner_license_action_before_pix(uuid,text,uuid)') IS NULL THEN
  ALTER FUNCTION licensing.owner_license_action(uuid,text,uuid) RENAME TO owner_license_action_before_pix;
  ALTER FUNCTION licensing.owner_license_action_before_pix(uuid,text,uuid) SET SCHEMA licensing_private;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION licensing.billing_payment_context(p_environment text,p_subscription_id text,p_checkout_id text DEFAULT NULL,p_reference text DEFAULT NULL,p_due date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$ BEGIN
 PERFORM licensing_private.require_backend(p_environment,'billing');
 IF p_subscription_id IS NULL AND p_checkout_id IS NOT NULL THEN
  RETURN (SELECT jsonb_build_object('request_id',r.id,'amount_minor',r.amount_minor,'period',r.period,'test_mode',l.test_mode,'payment_method','PIX') FROM licensing_private.checkout_requests r JOIN licensing.licenses l ON l.id=r.license_id WHERE r.environment=p_environment AND r.provider_id=p_checkout_id AND r.payment_method='PIX');
 END IF;
 RETURN licensing_private.billing_payment_context_before_pix(p_environment,p_subscription_id,p_checkout_id,p_reference,p_due);
END $$;
CREATE OR REPLACE FUNCTION licensing.apply_canonical_payment(p_environment text,p_event_id text,p_lease uuid,p_request uuid,p_payment jsonb,p_subscription jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r licensing_private.checkout_requests;l licensing.licenses;old licensing.provider_payments;until_at timestamptz;coverage timestamptz;eligible boolean;changed boolean;BEGIN
 IF p_payment->>'billing_type' IS DISTINCT FROM 'PIX' OR p_payment->>'subscription' IS NOT NULL THEN RETURN licensing_private.apply_canonical_payment_before_pix(p_environment,p_event_id,p_lease,p_request,p_payment,p_subscription);END IF;
 PERFORM licensing_private.require_backend(p_environment,'billing');PERFORM licensing_private.check_billing_lease(p_environment,p_event_id,p_lease);
 SELECT * INTO r FROM licensing_private.checkout_requests WHERE id=p_request AND environment=p_environment AND payment_method='PIX';
 IF NOT FOUND OR r.provider_id IS NULL OR p_payment->>'checkout_id' IS DISTINCT FROM r.provider_id OR p_subscription IS NOT NULL THEN RAISE EXCEPTION 'CHECKOUT_BINDING_MISMATCH';END IF;
 SELECT * INTO l FROM licensing.licenses WHERE id=r.license_id FOR UPDATE;PERFORM licensing_private.require_license_environment(l.id);
 IF p_payment->>'id' IS NULL OR p_payment->>'id'!~'^[a-zA-Z0-9_-]{1,200}$' OR p_payment->>'customer' IS NULL OR p_payment->>'customer'!~'^[a-zA-Z0-9_-]{1,200}$' OR (p_payment->>'amount_minor')::bigint IS DISTINCT FROM r.amount_minor OR p_payment->>'due_on' IS NULL THEN RAISE EXCEPTION 'INVALID_CANONICAL_PAYMENT';END IF;
 SELECT * INTO old FROM licensing.provider_payments WHERE environment=p_environment AND payment_id=p_payment->>'id';
 IF FOUND AND (old.license_id<>l.id OR old.subscription_id<>'pix:'||r.provider_id OR old.customer_id IS DISTINCT FROM p_payment->>'customer') THEN RAISE EXCEPTION 'PAYMENT_BINDING_CONFLICT';END IF;
 eligible:=p_payment->>'status' IN ('RECEIVED','CONFIRMED','DUNNING_RECEIVED') AND NOT COALESCE((p_payment->>'has_refund')::boolean,false) AND NOT COALESCE((p_payment->>'deleted')::boolean,false);
 IF eligible AND (p_payment->>'paid_on' IS NULL OR (p_payment->>'paid_on')::date>(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date) THEN RAISE EXCEPTION 'PAID_DATE_REQUIRED';END IF;
 SELECT coverage_until INTO until_at FROM licensing_private.pix_receipts WHERE environment=p_environment AND payment_id=p_payment->>'id';
 IF until_at IS NULL THEN until_at:=clock_timestamp()+CASE WHEN r.period='monthly' THEN interval '1 month' ELSE interval '1 year' END;END IF;
 changed:=old.payment_id IS NULL OR (old.status,old.eligible,old.has_refund) IS DISTINCT FROM (p_payment->>'status',eligible,COALESCE((p_payment->>'has_refund')::boolean,false));
 INSERT INTO licensing.provider_payments(environment,payment_id,license_id,subscription_id,customer_id,amount_minor,status,due_on,paid_on,coverage_until,eligible,has_refund,revision)
 VALUES(p_environment,p_payment->>'id',l.id,'pix:'||r.provider_id,p_payment->>'customer',r.amount_minor,p_payment->>'status',(p_payment->>'due_on')::date,(p_payment->>'paid_on')::date,until_at,eligible,COALESCE((p_payment->>'has_refund')::boolean,false),COALESCE(old.revision,0)+CASE WHEN changed THEN 1 ELSE 0 END)
 ON CONFLICT(environment,payment_id) DO UPDATE SET status=EXCLUDED.status,paid_on=EXCLUDED.paid_on,coverage_until=EXCLUDED.coverage_until,eligible=EXCLUDED.eligible,has_refund=EXCLUDED.has_refund,revision=EXCLUDED.revision,verified_at=clock_timestamp();
 IF eligible THEN INSERT INTO licensing_private.pix_receipts(environment,payment_id,request_id,license_id,coverage_until) VALUES(p_environment,p_payment->>'id',r.id,l.id,until_at) ON CONFLICT(environment,payment_id) DO NOTHING;END IF;
 IF changed THEN INSERT INTO licensing.provider_audit(license_id,environment,event_id,action,details) VALUES(l.id,p_environment,p_event_id,'payment_verified',jsonb_build_object('method','PIX','payment_id',p_payment->>'id','eligible',eligible,'amount_minor',r.amount_minor));END IF;
 SELECT max(p.coverage_until) INTO coverage FROM licensing.provider_payments p JOIN licensing_private.pix_receipts x USING(environment,payment_id) WHERE x.license_id=l.id AND p.environment=p_environment AND p.eligible AND NOT p.has_refund AND p.paid_on IS NOT NULL AND p.coverage_until>clock_timestamp();
 IF NOT l.complimentary AND l.payment_method='PIX' AND (l.billing_checkout_id=r.id OR l.status='active') THEN
  UPDATE licensing.licenses SET status=CASE WHEN coverage IS NOT NULL THEN 'active' ELSE 'pending' END,valid_until=coverage,updated_at=clock_timestamp() WHERE id=l.id;
 END IF;
 PERFORM licensing.finish_billing_event(p_environment,p_event_id,p_lease,'processed',NULL);RETURN jsonb_build_object('changed',changed);
END $$;
CREATE OR REPLACE FUNCTION licensing_private.current_paid_period(p_license uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT COALESCE((SELECT jsonb_build_object('until',p.coverage_until,'request',x.request_id,'environment',p.environment,'pix',true) FROM licensing.provider_payments p JOIN licensing_private.pix_receipts x USING(environment,payment_id) WHERE x.license_id=p_license AND p.environment=licensing_private.backend_environment() AND p.eligible AND NOT p.has_refund AND p.paid_on IS NOT NULL AND p.coverage_until>clock_timestamp() ORDER BY p.coverage_until DESC LIMIT 1),licensing_private.current_paid_period_before_pix(p_license))
$$;
CREATE OR REPLACE FUNCTION licensing_private.paid_company_ready(p_license uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT licensing_private.paid_company_ready_before_pix(p_license) OR (EXISTS(SELECT 1 FROM licensing.licenses WHERE id=p_license AND payment_method='PIX' AND status='active' AND NOT complimentary AND licensing_private.license_environment(id)) AND (licensing_private.current_paid_period(p_license)->>'pix')::boolean IS TRUE) $$;
CREATE OR REPLACE FUNCTION licensing.owner_license_action(p_id uuid,p_action text,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l licensing.licenses;paid jsonb;BEGIN
 PERFORM licensing_private.team_actor();SELECT * INTO l FROM licensing.licenses WHERE id=p_id AND owner_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED';END IF;
 IF p_action='request_reactivation' THEN PERFORM licensing_private.require_commercial_billing();END IF;
 IF l.payment_method<>'PIX' THEN PERFORM licensing_private.owner_license_action_before_pix(p_id,p_action,p_request);RETURN;END IF;
 PERFORM licensing_private.require_license_environment(l.id);
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('pix_owner_action',p_id,p_action)) THEN RETURN;END IF;
 IF p_action NOT IN ('cancel','request_reactivation') OR p_action IS NULL THEN RAISE EXCEPTION 'INVALID_ACTION';END IF;
 paid:=licensing_private.current_paid_period(l.id);
 UPDATE licensing.licenses SET status=CASE WHEN paid IS NOT NULL THEN 'active' WHEN p_action='cancel' THEN 'cancelled' ELSE 'reactivation_requested' END,cancel_at_period_end=p_action='cancel' AND paid IS NOT NULL,valid_until=CASE WHEN paid IS NOT NULL THEN (paid->>'until')::timestamptz ELSE valid_until END,updated_at=clock_timestamp() WHERE id=l.id;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(l.id,auth.uid(),p_action,jsonb_build_object('method','PIX','paid_until',paid->>'until','no_automatic_debit',true));
END $$;
REVOKE ALL ON FUNCTION licensing.select_payment_method(uuid,text,uuid),licensing.start_company_purchase(uuid,text,integer,bigint,text,uuid),licensing.billing_payment_context(text,text,text,text,date),licensing.apply_canonical_payment(text,text,uuid,uuid,jsonb,jsonb),licensing.owner_license_action(uuid,text,uuid),licensing_private.billing_payment_context_before_pix(text,text,text,text,date),licensing_private.apply_canonical_payment_before_pix(text,text,uuid,uuid,jsonb,jsonb),licensing_private.paid_company_ready_before_pix(uuid),licensing_private.current_paid_period_before_pix(uuid),licensing_private.owner_license_action_before_pix(uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION licensing.owner_company_purchase_choices() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION licensing_private.current_paid_period(uuid),licensing_private.paid_company_ready(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION licensing.owner_company_purchase_choices() TO authenticated;
GRANT EXECUTE ON FUNCTION licensing.select_payment_method(uuid,text,uuid),licensing.start_company_purchase(uuid,text,integer,bigint,text,uuid),licensing.owner_license_action(uuid,text,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION licensing.billing_payment_context(text,text,text,text,date),licensing.apply_canonical_payment(text,text,uuid,uuid,jsonb,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
