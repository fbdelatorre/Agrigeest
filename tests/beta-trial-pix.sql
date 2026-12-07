BEGIN;
UPDATE licensing_private.backend_configuration SET environment='production',project_ref='qnhykflwwihdpahvktmb',operational_enabled=true,billing_enabled=true,offline_enabled=true,production_approved=true WHERE singleton;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('bc000000-0000-4000-8000-000000000001','beta-admin@example.test',now()),
 ('bc000000-0000-4000-8000-000000000002','beta-owner@example.test',now()),
 ('bc000000-0000-4000-8000-000000000003','trial-owner@example.test',now()),
 ('bc000000-0000-4000-8000-000000000004','other-owner@example.test',now());
INSERT INTO auth.sessions(id,user_id) SELECT ('bd000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,('bc000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid FROM generate_series(1,4)n;
INSERT INTO licensing_private.platform_admins(user_id,require_mfa) VALUES('bc000000-0000-4000-8000-000000000001',true);
INSERT INTO auth.mfa_factors(id,user_id,friendly_name,factor_type,status,secret,created_at,updated_at) VALUES(gen_random_uuid(),'bc000000-0000-4000-8000-000000000001','ISOLATED FIXTURE','totp','verified','FICTITIOUS',now(),now());
CREATE TEMP TABLE beta_test(org uuid,lic uuid,request uuid);
SELECT set_config('request.jwt.claim.sub','bc000000-0000-4000-8000-000000000001',true),set_config('request.jwt.claims','{"sub":"bc000000-0000-4000-8000-000000000001","session_id":"bd000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
INSERT INTO licensing.plan_prices(kind,period,amount_minor) SELECT k,p,1000 FROM unnest(ARRAY['farm','consultancy'])k CROSS JOIN unnest(ARRAY['monthly','annual'])p ON CONFLICT(kind,period) DO NOTHING;
SELECT licensing.admin_set_release_mode('beta',(licensing.admin_release_status()->>'version')::uuid,gen_random_uuid());
SELECT set_config('request.jwt.claim.sub','bc000000-0000-4000-8000-000000000002',true),set_config('request.jwt.claims','{"sub":"bc000000-0000-4000-8000-000000000002","session_id":"bd000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
INSERT INTO beta_test(org) SELECT licensing.create_evaluation_company('Fazenda BETA ISOLADA','farm',false,'be000000-0000-4000-8000-000000000001');
UPDATE beta_test SET lic=(SELECT license_id FROM licensing_private.organizations WHERE id=org);
DO $$ DECLARE result uuid;BEGIN
 SELECT licensing.create_evaluation_company('Fazenda BETA ISOLADA','farm',false,'be000000-0000-4000-8000-000000000001') INTO result;
 IF result<>(SELECT org FROM beta_test) OR NOT licensing_private.license_live((SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'BETA_CREATE_OR_IDEMPOTENCY_FAILED';END IF;
 BEGIN PERFORM licensing.admin_set_release_mode('commercial',(SELECT version FROM licensing_private.release_policy),gen_random_uuid());RAISE EXCEPTION 'EXPECTED_ADMIN_DENIAL';EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%PLATFORM_ADMIN_REQUIRED%' THEN RAISE;END IF;END;
 BEGIN PERFORM licensing.start_purchase('farm','monthly','Cobranca bloqueada',0,1000,'production',gen_random_uuid());RAISE EXCEPTION 'EXPECTED_BETA_DENIAL';EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%BETA_NO_CHARGE%' THEN RAISE;END IF;END;
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM licensing.apply_canonical_payment('production','evt_fake',gen_random_uuid(),gen_random_uuid(),'{}',NULL);RAISE EXCEPTION 'EXPECTED_PAYMENT_DENIAL';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM 1 FROM licensing_private.evaluation_access;RAISE EXCEPTION 'EXPECTED_PRIVATE_DENIAL';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','bc000000-0000-4000-8000-000000000001',true),set_config('request.jwt.claims','{"sub":"bc000000-0000-4000-8000-000000000001","session_id":"bd000000-0000-4000-8000-000000000001","aal":"aal2"}',true);
SELECT licensing.admin_set_release_mode('commercial',(licensing.admin_release_status()->>'version')::uuid,gen_random_uuid());
DO $$ BEGIN IF licensing_private.license_live((SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'BETA_DID_NOT_END';END IF;IF NOT EXISTS(SELECT 1 FROM public.institutions WHERE name='Fazenda BETA ISOLADA') THEN RAISE EXCEPTION 'COMPANY_LOST';END IF;END $$;
SELECT set_config('request.jwt.claim.sub','bc000000-0000-4000-8000-000000000003',true),set_config('request.jwt.claims','{"sub":"bc000000-0000-4000-8000-000000000003","session_id":"bd000000-0000-4000-8000-000000000003","aal":"aal1"}',true);
SELECT licensing.create_evaluation_company('Fazenda TESTE 15 DIAS','farm',true,gen_random_uuid());
DO $$ DECLARE l uuid;expires timestamptz;BEGIN
 SELECT license_id,expires_at INTO l,expires FROM licensing_private.evaluation_access WHERE owner_id=auth.uid();
 IF NOT licensing_private.license_live(l) OR expires<now()+interval '14 days 23 hours' OR expires>clock_timestamp()+interval '15 days 1 minute' THEN RAISE EXCEPTION 'TRIAL_DEADLINE_FAILED';END IF;
 UPDATE licensing_private.evaluation_access SET expires_at=now()-interval '1 second' WHERE license_id=l;
 IF licensing_private.license_live(l) THEN RAISE EXCEPTION 'EXPIRED_TRIAL_WRITABLE';END IF;
 IF (licensing.release_status()->>'trial_available')::boolean THEN RAISE EXCEPTION 'TRIAL_RENEWED';END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','bc000000-0000-4000-8000-000000000004',true),set_config('request.jwt.claims','{"sub":"bc000000-0000-4000-8000-000000000004","session_id":"bd000000-0000-4000-8000-000000000004","aal":"aal1"}',true);
DO $$ BEGIN
 BEGIN PERFORM licensing.start_company_purchase((SELECT org FROM beta_test),'monthly',0,1000,'PIX',gen_random_uuid());RAISE EXCEPTION 'EXPECTED_OWNER_DENIAL';EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%OWNER_REQUIRED%' THEN RAISE;END IF;END;
END $$;
SELECT set_config('request.jwt.claim.sub','bc000000-0000-4000-8000-000000000002',true),set_config('request.jwt.claims','{"sub":"bc000000-0000-4000-8000-000000000002","session_id":"bd000000-0000-4000-8000-000000000002","aal":"aal1"}',true);
SELECT licensing.start_company_purchase(org,'monthly',0,(licensing.quote_plan('farm','monthly',0)->>'amount_minor')::bigint,'PIX',gen_random_uuid()) FROM beta_test;
UPDATE beta_test SET request=gen_random_uuid();
SELECT licensing.reserve_checkout(lic,request,'production') FROM beta_test;
SELECT licensing.claim_checkout('bc000000-0000-4000-8000-000000000002',request) FROM beta_test;
SELECT licensing.finish_checkout('bc000000-0000-4000-8000-000000000002',request,'checkout_pix_isolated') FROM beta_test;
DO $$ DECLARE ctx jsonb;BEGIN
 ctx:=licensing.billing_payment_context('production',NULL,'checkout_pix_isolated',NULL,current_date);
 IF ctx->>'payment_method'<>'PIX' OR (ctx->>'request_id')::uuid<>(SELECT request FROM beta_test) THEN RAISE EXCEPTION 'PIX_CONTEXT_FAILED';END IF;
END $$;
SELECT licensing.ingest_asaas_event('production','{"id":"evt_beta_pix","event":"PAYMENT_RECEIVED","payment":{"id":"pay_beta_pix"}}');
DO $$ DECLARE job jsonb;payment jsonb;expires timestamptz;BEGIN
 job:=licensing.claim_billing_event('production','evt_beta_pix');
 payment:=jsonb_build_object('id','pay_beta_pix','subscription',NULL,'billing_type','PIX','customer','cus_beta_test','checkout_id','checkout_pix_isolated','amount_minor',(SELECT amount_minor FROM licensing.licenses WHERE id=(SELECT lic FROM beta_test)),'status','RECEIVED','due_on',current_date::text,'paid_on',current_date::text,'deleted',false,'has_refund',false);
 PERFORM licensing.apply_canonical_payment('production','evt_beta_pix',(job->>'lease')::uuid,(SELECT request FROM beta_test),payment,NULL);
 SELECT valid_until INTO expires FROM licensing.licenses WHERE id=(SELECT lic FROM beta_test);
 IF expires<now()+interval '27 days' OR NOT licensing_private.license_live((SELECT lic FROM beta_test)) OR NOT licensing_private.paid_company_ready((SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'PIX_PAID_COVERAGE_FAILED';END IF;
 PERFORM licensing.owner_license_action((SELECT lic FROM beta_test),'cancel',gen_random_uuid());
 IF NOT licensing_private.license_live((SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'PIX_CANCEL_LOST_PAID_COVERAGE';END IF;
 PERFORM licensing.owner_license_action((SELECT lic FROM beta_test),'request_reactivation',gen_random_uuid());
 IF (SELECT cancel_at_period_end FROM licensing.licenses WHERE id=(SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'PIX_RESUME_FAILED';END IF;
 PERFORM licensing.ingest_asaas_event('production','{"id":"evt_beta_pix_repeat","event":"PAYMENT_RECEIVED","payment":{"id":"pay_beta_pix"}}');
 job:=licensing.claim_billing_event('production','evt_beta_pix_repeat');
 PERFORM licensing.apply_canonical_payment('production','evt_beta_pix_repeat',(job->>'lease')::uuid,(SELECT request FROM beta_test),payment,NULL);
 IF expires IS DISTINCT FROM (SELECT valid_until FROM licensing.licenses WHERE id=(SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'PIX_DUPLICATE_EXTENDED_PERIOD';END IF;
 PERFORM licensing.ingest_asaas_event('production','{"id":"evt_beta_pix_refund","event":"PAYMENT_REFUNDED","payment":{"id":"pay_beta_pix"}}');
 job:=licensing.claim_billing_event('production','evt_beta_pix_refund');payment:=payment||'{"status":"REFUNDED","has_refund":true}'::jsonb;
 PERFORM licensing.apply_canonical_payment('production','evt_beta_pix_refund',(job->>'lease')::uuid,(SELECT request FROM beta_test),payment,NULL);
 IF licensing_private.license_live((SELECT lic FROM beta_test)) THEN RAISE EXCEPTION 'PIX_REFUND_RETAINED_ACCESS';END IF;
END $$;
ROLLBACK;
