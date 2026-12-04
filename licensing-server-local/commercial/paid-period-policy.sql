-- Additive policy: cancelling renewal preserves verified paid access.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE licensing.licenses ADD COLUMN cancel_at_period_end boolean NOT NULL DEFAULT false;
ALTER TABLE licensing_private.subscription_changes DROP CONSTRAINT subscription_changes_action_check;
ALTER TABLE licensing_private.subscription_changes ADD CONSTRAINT subscription_changes_action_check CHECK(action IN ('suspend','extras','checkout_cancel','resume'));

CREATE FUNCTION licensing_private.current_paid_period(p_license uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH RECURSIVE eligible AS(
 SELECT p.coverage_until,p.due_on,p.verified_at,p.payment_id,b.request_id,b.subscription_id,b.environment
 FROM licensing.licenses l JOIN licensing.provider_payments p ON p.license_id=l.id
 JOIN licensing_private.billing_contracts b ON b.environment=p.environment AND b.subscription_id=p.subscription_id AND b.license_id=l.id AND b.customer_id=p.customer_id
 WHERE l.id=p_license AND NOT l.complimentary AND l.amount_minor>0 AND licensing_private.license_environment(l.id)
 AND p.environment=licensing_private.backend_environment() AND p.eligible AND NOT p.has_refund AND p.paid_on IS NOT NULL
 AND p.status IN ('RECEIVED','CONFIRMED','DUNNING_RECEIVED') AND p.coverage_until>clock_timestamp()
 ),coverage AS(
 SELECT * FROM eligible WHERE (due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')<=clock_timestamp()
 UNION
 SELECT e.* FROM coverage c JOIN eligible e ON e.environment=c.environment AND e.subscription_id=c.subscription_id AND e.request_id=c.request_id AND (e.due_on::timestamp AT TIME ZONE 'America/Sao_Paulo')<=c.coverage_until AND e.coverage_until>c.coverage_until
 ) SELECT jsonb_build_object('until',coverage_until,'request',request_id,'subscription',subscription_id,'environment',environment) FROM coverage ORDER BY coverage_until DESC,verified_at DESC,payment_id LIMIT 1
$$;
CREATE FUNCTION licensing_private.queue_subscription_resume(p_license uuid,p_period jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN
 UPDATE licensing_private.subscription_changes SET state='superseded',lease_token=NULL,updated_at=now() WHERE license_id=p_license AND action IN ('suspend','resume','extras') AND state IN ('pending','processing','failed','review','scheduled');
 INSERT INTO licensing_private.subscription_changes(license_id,environment,subscription_id,action,actor_id,effective_on,target_minor,target_extras)
 SELECT p_license,p_period->>'environment',p_period->>'subscription','resume',owner_id,((p_period->>'until')::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date,amount_minor,extras FROM licensing.licenses WHERE id=p_license;
END $$;
CREATE OR REPLACE FUNCTION licensing.owner_license_action(p_id uuid,p_action text,p_request uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE l licensing.licenses;paid jsonb;BEGIN
 PERFORM licensing_private.team_actor();SELECT * INTO l FROM licensing.licenses WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR l.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'OWNER_REQUIRED' USING ERRCODE='42501';END IF;
 PERFORM licensing_private.require_license_environment(p_id);
 IF NOT licensing_private.request_once(p_request,jsonb_build_array('owner_action',p_id,p_action)) THEN RETURN;END IF;
 paid:=licensing_private.current_paid_period(p_id);
 IF p_action='cancel' THEN
  IF paid IS NOT NULL THEN
   UPDATE licensing.licenses SET status='active',cancel_at_period_end=true,valid_until=(paid->>'until')::timestamptz,billing_checkout_id=(paid->>'request')::uuid,activation_required_after=NULL,updated_at=clock_timestamp() WHERE id=p_id;
   UPDATE licensing_private.billing_control SET last_revision=(SELECT billing_revision FROM licensing.licenses WHERE id=p_id) WHERE license_id=p_id;
   PERFORM licensing_private.queue_subscription_stop(p_id);PERFORM licensing_private.queue_checkout_revocations(p_id);
  ELSE UPDATE licensing.licenses SET status='cancelled',cancel_at_period_end=false,updated_at=clock_timestamp() WHERE id=p_id;END IF;
 ELSIF p_action='request_reactivation' THEN
  IF l.status NOT IN ('cancelled','reactivation_requested') AND NOT l.cancel_at_period_end THEN RAISE EXCEPTION 'LICENSE_NOT_CANCELLED';END IF;
  IF paid IS NOT NULL THEN
   UPDATE licensing.licenses SET status='active',cancel_at_period_end=false,valid_until=(paid->>'until')::timestamptz,billing_checkout_id=(paid->>'request')::uuid,activation_required_after=NULL,updated_at=clock_timestamp() WHERE id=p_id;
   UPDATE licensing_private.billing_control SET last_revision=(SELECT billing_revision FROM licensing.licenses WHERE id=p_id) WHERE license_id=p_id;
   PERFORM licensing_private.queue_subscription_resume(p_id,paid);
  ELSE UPDATE licensing.licenses SET status='reactivation_requested',cancel_at_period_end=false,billing_checkout_id=NULL,activation_required_after=clock_timestamp(),updated_at=clock_timestamp() WHERE id=p_id;END IF;
 ELSE RAISE EXCEPTION 'INVALID_ACTION';END IF;
 INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(p_id,auth.uid(),p_action,jsonb_build_object('paid_until',paid->>'until','access_preserved',paid IS NOT NULL,'payment_required',p_action='request_reactivation' AND paid IS NULL));
END $$;

CREATE FUNCTION licensing.prepare_subscription_resume(p_id uuid,p_lease uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ DECLARE job licensing_private.subscription_changes;l licensing.licenses;paid jsonb;BEGIN
 PERFORM licensing_private.check_subscription_lease(p_id,p_lease);SELECT * INTO job FROM licensing_private.subscription_changes WHERE id=p_id;
 SELECT * INTO l FROM licensing.licenses WHERE id=job.license_id FOR UPDATE;PERFORM licensing_private.require_backend(job.environment,'billing');
 paid:=licensing_private.current_paid_period(l.id);
 IF job.action<>'resume' OR l.status<>'active' OR l.cancel_at_period_end OR paid IS NULL OR paid->>'subscription'<>job.subscription_id OR (paid->>'request')::uuid IS DISTINCT FROM l.billing_checkout_id THEN RAISE EXCEPTION 'RESUME_NOT_AUTHORIZED';END IF;
 IF job.effective_on IS NULL OR job.effective_on<((paid->>'until')::timestamptz AT TIME ZONE 'America/Sao_Paulo')::date OR job.effective_on<=(clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'RESUME_DATE_REQUIRES_REVIEW';END IF;
 RETURN jsonb_build_object('next_due_on',job.effective_on::text,'amount_minor',l.amount_minor);
END $$;
REVOKE ALL ON FUNCTION licensing_private.current_paid_period(uuid),licensing_private.queue_subscription_resume(uuid,jsonb),licensing.prepare_subscription_resume(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION licensing.prepare_subscription_resume(uuid,uuid) TO service_role;
DO $$ DECLARE owner_name text;f record;BEGIN
 SELECT pg_get_userbyid(proowner) INTO owner_name FROM pg_proc WHERE oid='licensing_private.require_backend(text,text)'::regprocedure;
 FOR f IN SELECT unnest(ARRAY['licensing_private.current_paid_period(uuid)','licensing_private.queue_subscription_resume(uuid,jsonb)','licensing.prepare_subscription_resume(uuid,uuid)']) AS signature LOOP EXECUTE format('ALTER FUNCTION %s OWNER TO %I',f.signature,owner_name);END LOOP;
END $$;

-- Preserve each installed function's environment/session checks and all unrelated logic.
DO $$ DECLARE f record;body text;old text;BEGIN
 FOR f IN SELECT p.oid,n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname,p.proname) IN (('licensing_private','queue_subscription_stop'),('licensing','operational_plans'),('licensing','finish_subscription_change')) LOOP
  body:=pg_get_functiondef(f.oid);
  IF f.proname='queue_subscription_stop' THEN
   old:='action=''extras'' AND state IN';IF strpos(body,old)=0 THEN RAISE EXCEPTION 'QUEUE_STOP_SOURCE_CHANGED';END IF;
   body:=replace(body,old,'action IN (''extras'',''resume'') AND state IN');
  ELSIF f.proname='operational_plans' THEN
   old:='''valid_until'',l.valid_until';IF strpos(body,old)=0 THEN RAISE EXCEPTION 'PLAN_SOURCE_CHANGED';END IF;
   body:=replace(body,old,'''cancel_at_period_end'',l.cancel_at_period_end,'||old);
  ELSE
   old:='IF p_result=''done'' AND job.action=''extras'' THEN';IF strpos(body,old)=0 THEN RAISE EXCEPTION 'FINISH_SOURCE_CHANGED';END IF;
   body:=replace(body,old,'IF p_result=''done'' AND job.action=''resume'' THEN PERFORM licensing.prepare_subscription_resume(p_id,p_lease);END IF; '||old);
  END IF;EXECUTE body;
 END LOOP;
END $$;
COMMIT;
