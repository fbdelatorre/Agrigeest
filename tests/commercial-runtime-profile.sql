-- Cenários exclusivamente locais. Nenhuma chamada ao provedor; tudo sofre ROLLBACK.
BEGIN;
DO $$ BEGIN IF current_database()!~'^agrigest_commercial_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'ISOLATED_COMMERCIAL_TEST_REQUIRED';END IF;
 IF EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE environment IS NOT NULL OR operational_enabled OR billing_enabled OR offline_enabled OR production_approved) THEN RAISE EXCEPTION 'PROFILE_MUST_START_DISABLED';END IF;
 BEGIN PERFORM licensing_private.require_backend(NULL,'billing');RAISE EXCEPTION 'UNCONFIGURED_BACKEND_ALLOWED';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
CREATE TEMP TABLE commercial_fixture(owner_id uuid,owner_session uuid DEFAULT gen_random_uuid(),admin_id uuid DEFAULT gen_random_uuid(),admin_session uuid DEFAULT gen_random_uuid(),paid uuid,free uuid,sandbox uuid DEFAULT gen_random_uuid(),checkout uuid DEFAULT gen_random_uuid(),company uuid,farm uuid,installation uuid DEFAULT gen_random_uuid());
INSERT INTO commercial_fixture(owner_id) SELECT owner_id FROM licensing_private.organizations WHERE operational_institution_id IS NOT NULL ORDER BY id LIMIT 1;
DO $$ BEGIN IF (SELECT count(*) FROM commercial_fixture)<>1 THEN RAISE EXCEPTION 'CONFIRMED_OWNER_REQUIRED';END IF;END $$;
SET LOCAL session_replication_role=replica;
INSERT INTO auth.users(id,email,email_confirmed_at) SELECT admin_id,'commercial-admin-'||admin_id||'@example.test',now() FROM commercial_fixture;
SET LOCAL session_replication_role=origin;
INSERT INTO auth.sessions(id,user_id) SELECT owner_session,owner_id FROM commercial_fixture UNION ALL SELECT admin_session,admin_id FROM commercial_fixture;
INSERT INTO auth.mfa_factors(id,user_id,friendly_name,factor_type,status,secret,created_at,updated_at) SELECT gen_random_uuid(),admin_id,'Fixture MFA','totp','verified','fictitious-test-only',now(),now() FROM commercial_fixture;
INSERT INTO licensing_private.platform_admins(user_id) SELECT admin_id FROM commercial_fixture;
GRANT ALL ON commercial_fixture TO authenticated,service_role;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 BEGIN UPDATE licensing_private.backend_configuration SET billing_enabled=true;RAISE EXCEPTION 'USER_CHANGED_CONFIGURATION';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$ BEGIN
 BEGIN UPDATE licensing_private.backend_configuration SET billing_enabled=true;RAISE EXCEPTION 'SERVICE_CHANGED_CONFIGURATION';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
UPDATE licensing_private.backend_configuration SET environment='production',project_ref='aaaaaaaaaaaaaaaaaaaa';
DO $$ BEGIN
 BEGIN UPDATE licensing_private.backend_configuration SET operational_enabled=true;RAISE EXCEPTION 'PRODUCTION_WITHOUT_APPROVAL';EXCEPTION WHEN check_violation THEN NULL;END;
 BEGIN UPDATE licensing_private.backend_configuration SET environment='sandbox';RAISE EXCEPTION 'ENVIRONMENT_CHANGED';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'BACKEND_ENVIRONMENT_IMMUTABLE' THEN RAISE;END IF;END;
END $$;
-- Aprovação fictícia apenas nesta transação isolada, sem chaves ou acesso externo.
UPDATE licensing_private.backend_configuration SET production_approved=true,operational_enabled=true,billing_enabled=true,offline_enabled=true;
INSERT INTO licensing.licenses(id,owner_id,label,kind,period,status,amount_minor,test_mode,complimentary) SELECT sandbox,owner_id,'Sandbox invisível em produção','farm','monthly','active',0,true,true FROM commercial_fixture;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',admin_id,'session_id',admin_session,'aal','aal2')::text,true) FROM commercial_fixture;
DO $$ DECLARE f record;BEGIN
 SELECT * INTO f FROM commercial_fixture;
 IF NOT licensing.is_platform_admin() THEN RAISE EXCEPTION 'MFA_ADMIN_DENIED';END IF;
 UPDATE commercial_fixture SET free=licensing.admin_create_license(f.owner_id,'Cortesia comercial','farm','monthly',0,0,gen_random_uuid());
 SELECT * INTO f FROM commercial_fixture;PERFORM licensing.admin_set_license(f.free,'grant_free',NULL,'Cortesia autorizada em teste',gen_random_uuid());
 BEGIN PERFORM licensing.admin_set_test_mode(f.free,true,gen_random_uuid());RAISE EXCEPTION 'LICENSE_CONVERTED_TO_SANDBOX';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'LICENSE_ENVIRONMENT_IMMUTABLE' THEN RAISE;END IF;END;
 PERFORM licensing.admin_set_plan_price('farm','monthly',1000,gen_random_uuid());PERFORM licensing.admin_set_extra_price('farm','monthly',200,gen_random_uuid());
 PERFORM licensing.admin_set_plan_price('consultancy','monthly',1000,gen_random_uuid());PERFORM licensing.admin_set_extra_price('consultancy','monthly',200,gen_random_uuid());
END $$;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id,'session_id',owner_session)::text,true) FROM commercial_fixture;
DO $$ DECLARE f record;q jsonb;BEGIN
 SELECT * INTO f FROM commercial_fixture;
 IF EXISTS(SELECT 1 FROM licensing.licenses WHERE id=f.sandbox) OR licensing.is_active(f.sandbox) THEN RAISE EXCEPTION 'SANDBOX_VISIBLE_IN_PRODUCTION';END IF;
 BEGIN PERFORM licensing.apply_canonical_payment('production','evt_client_fake',gen_random_uuid(),gen_random_uuid(),'{}','{}');RAISE EXCEPTION 'CLIENT_CONFIRMED_PAYMENT';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF NOT licensing.is_active(f.free) THEN RAISE EXCEPTION 'COMPLIMENTARY_LICENSE_DENIED';END IF;
 q:=licensing.quote_plan('farm','monthly',1);IF q->>'users'<>'5' OR q->>'devices'<>'8' THEN RAISE EXCEPTION 'FARM_EXTRA_CAPACITY_WRONG';END IF;
 q:=licensing.quote_plan('consultancy','monthly',1);IF q->>'users'<>'5' OR q->>'devices'<>'7' THEN RAISE EXCEPTION 'CONSULTANCY_EXTRA_CAPACITY_WRONG';END IF;
 BEGIN PERFORM licensing.start_purchase('farm','monthly','Ambiente errado',0,1000,'sandbox',gen_random_uuid());RAISE EXCEPTION 'SANDBOX_PURCHASE_ALLOWED';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'BILLING_ENVIRONMENT_MISMATCH' THEN RAISE;END IF;END;
 UPDATE commercial_fixture SET paid=licensing.start_purchase('farm','monthly','Compra comercial fictícia',0,1000,'production',gen_random_uuid());SELECT * INTO f FROM commercial_fixture;
 IF licensing.is_active(f.paid) THEN RAISE EXCEPTION 'LICENSE_ACTIVE_BEFORE_PAYMENT';END IF;
 IF NOT EXISTS(SELECT 1 FROM licensing.licenses WHERE id=f.paid AND NOT test_mode AND status='pending') THEN RAISE EXCEPTION 'PURCHASE_ENVIRONMENT_WRONG';END IF;
 PERFORM licensing.reserve_checkout(f.paid,f.checkout,'production');
END $$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $$ DECLARE f record;j jsonb;r jsonb;p jsonb;s jsonb;evt text;due date:=(now() AT TIME ZONE 'America/Sao_Paulo')::date;until_date timestamptz;BEGIN
 SELECT * INTO f FROM commercial_fixture;
 BEGIN PERFORM licensing.mark_billing_test_event('evt_fixture_forbidden');RAISE EXCEPTION 'PRODUCTION_MARKED_TEST_EVENT';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'BILLING_ENVIRONMENT_MISMATCH' THEN RAISE;END IF;END;
 BEGIN PERFORM licensing.ingest_asaas_event('sandbox',jsonb_build_object('id','evt_wrong_environment','event','PAYMENT_RECEIVED'));RAISE EXCEPTION 'WRONG_ENVIRONMENT_WEBHOOK_ALLOWED';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'BILLING_ENVIRONMENT_MISMATCH' THEN RAISE;END IF;END;
 r:=licensing.claim_checkout(f.owner_id,f.checkout);IF r->>'environment'<>'production' OR (r->>'amount_minor')::bigint<>1000 THEN RAISE EXCEPTION 'SERVER_CHECKOUT_WRONG';END IF;
 PERFORM licensing.finish_checkout(f.owner_id,f.checkout,'checkout_commercial_profile');
 p:=jsonb_build_object('id','pay_commercial_profile','subscription','sub_commercial_profile','customer','cus_commercial_profile','amount_minor',1000,'status','RECEIVED','due_on',due,'paid_on',due,'checkout_id','checkout_commercial_profile','deleted',false,'has_refund',false);
 s:=jsonb_build_object('id','sub_commercial_profile','customer','cus_commercial_profile','amount_minor',1000,'cycle','MONTHLY','checkout_id','checkout_commercial_profile','reference',f.paid||':'||f.checkout);
 evt:='evt_commercial_'||gen_random_uuid();PERFORM licensing.ingest_asaas_event('production',jsonb_build_object('id',evt,'event','PAYMENT_RECEIVED','payment',jsonb_build_object('id',p->>'id')));
 j:=licensing.claim_billing_event('production',evt);r:=licensing.apply_canonical_payment('production',evt,(j->>'lease')::uuid,f.checkout,p,s);IF r->>'license_status'<>'active' THEN RAISE EXCEPTION 'CANONICAL_PAYMENT_DID_NOT_ACTIVATE';END IF;until_date:=(r->>'valid_until')::timestamptz;
 evt:='evt_commercial_replay_'||gen_random_uuid();PERFORM licensing.ingest_asaas_event('production',jsonb_build_object('id',evt,'event','PAYMENT_RECEIVED','payment',jsonb_build_object('id',p->>'id')));
 j:=licensing.claim_billing_event('production',evt);r:=licensing.apply_canonical_payment('production',evt,(j->>'lease')::uuid,f.checkout,p,s);IF (r->>'changed')::boolean OR (r->>'valid_until')::timestamptz<>until_date THEN RAISE EXCEPTION 'PAYMENT_REPLAY_EXTENDED_LICENSE';END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id,'session_id',owner_session)::text,true) FROM commercial_fixture;
DO $$ DECLARE f record;choices jsonb;BEGIN
 SELECT * INTO f FROM commercial_fixture;choices:=licensing.operational_company_choices();
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(choices->'licenses') l WHERE l->>'id'=f.paid::text AND (l->>'ready')::boolean) THEN RAISE EXCEPTION 'VERIFIED_COMPANY_PAYMENT_NOT_RECOGNIZED';END IF;
 UPDATE commercial_fixture SET company=licensing.operational_bind_license(f.paid,(SELECT updated_at FROM licensing.licenses WHERE id=f.paid),NULL,NULL,NULL,'Fazenda comercial fictícia',gen_random_uuid());
END $$;
RESET ROLE;
UPDATE commercial_fixture f SET farm=o.operational_institution_id FROM licensing_private.organizations o WHERE o.id=f.company;
SET LOCAL ROLE authenticated;
SELECT set_config('request.headers',jsonb_build_object('x-agrigest-institution-id',farm)::text,true) FROM commercial_fixture;
DO $$ DECLARE f record;grant_payload jsonb;BEGIN
 SELECT * INTO f FROM commercial_fixture;PERFORM licensing.register_device(f.paid,f.installation,repeat('a',64),'Dispositivo comercial fictício');
 IF NOT licensing.workspace_can(f.company,'monitoring',true) THEN RAISE EXCEPTION 'COMMERCIAL_DEVICE_DENIED';END IF;
 grant_payload:=licensing.operational_offline_authorization(f.paid,f.installation,repeat('a',64));
 IF grant_payload->>'aud'<>'agrigest-offline-v1:aaaaaaaaaaaaaaaaaaaa' OR (grant_payload->>'expires_at')::bigint-(grant_payload->>'issued_at')::bigint>7*86400 THEN RAISE EXCEPTION 'COMMERCIAL_OFFLINE_SCOPE_WRONG';END IF;
 PERFORM licensing.owner_license_action(f.paid,'cancel',gen_random_uuid());
 IF licensing.is_active(f.paid) OR licensing.workspace_can(f.company,'monitoring',true) OR NOT licensing.workspace_can(f.company,'areas',false) THEN RAISE EXCEPTION 'CANCELLED_LICENSE_HISTORY_OR_WRITE_WRONG';END IF;
 PERFORM licensing.owner_license_action(f.paid,'request_reactivation',gen_random_uuid());IF licensing.is_active(f.paid) THEN RAISE EXCEPTION 'PAID_REACTIVATION_WITHOUT_PAYMENT';END IF;
 PERFORM licensing.owner_license_action(f.free,'cancel',gen_random_uuid());PERFORM licensing.owner_license_action(f.free,'request_reactivation',gen_random_uuid());
END $$;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',admin_id,'session_id',admin_session,'aal','aal2')::text,true) FROM commercial_fixture;
DO $$ DECLARE f record;BEGIN SELECT * INTO f FROM commercial_fixture;
 BEGIN PERFORM licensing.admin_approve_reactivation(f.paid,(SELECT updated_at FROM licensing.licenses WHERE id=f.paid),'Não liberar licença paga',gen_random_uuid());RAISE EXCEPTION 'PAID_ADMIN_REACTIVATION_ALLOWED';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'COMPLIMENTARY_REACTIVATION_REQUIRED' THEN RAISE;END IF;END;
 PERFORM licensing.admin_approve_reactivation(f.free,(SELECT updated_at FROM licensing.licenses WHERE id=f.free),'Cortesia reativada em teste',gen_random_uuid());IF NOT licensing.is_active(f.free) THEN RAISE EXCEPTION 'COMPLIMENTARY_REACTIVATION_DENIED';END IF;
END $$;
RESET ROLE;
UPDATE licensing_private.backend_configuration SET billing_enabled=false,offline_enabled=false;
SET LOCAL ROLE service_role;
DO $$ BEGIN
 BEGIN PERFORM licensing.ingest_asaas_event('production',jsonb_build_object('id','evt_disabled','event','PAYMENT_RECEIVED'));RAISE EXCEPTION 'DISABLED_BILLING_ALLOWED';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id,'session_id',owner_session)::text,true) FROM commercial_fixture;
DO $$ BEGIN
 BEGIN PERFORM licensing.start_purchase('farm','monthly','Bloqueado',0,1000,'production',gen_random_uuid());RAISE EXCEPTION 'DISABLED_PURCHASE_ALLOWED';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
ROLLBACK;
