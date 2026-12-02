-- Somente cópia isolada. Nenhuma aprovação desta transação vale para produção.
BEGIN;
DO $$ BEGIN IF current_database()!~'^agrigest_activation_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'ISOLATED_ACTIVATION_REQUIRED';END IF;END $$;
CREATE TEMP TABLE activation_fixture(organization uuid,license uuid,institution uuid,owner_id uuid,manager_id uuid,area uuid,season uuid,new_report uuid DEFAULT gen_random_uuid(),before_license jsonb,before_backend jsonb,before_enforce boolean,saved_report jsonb);
INSERT INTO activation_fixture(organization,license,institution,owner_id,manager_id,area,season,before_license,before_backend,before_enforce)
 SELECT o.id,l.id,o.operational_institution_id,o.owner_id,'__MANAGER__',
 (SELECT id FROM public.areas WHERE institution_id=o.operational_institution_id ORDER BY id LIMIT 1),
 (SELECT id FROM public.seasons WHERE institution_id=o.operational_institution_id ORDER BY start_date DESC,id LIMIT 1),to_jsonb(l),to_jsonb(c),e.enforce
 FROM licensing_private.organizations o JOIN licensing.licenses l ON l.id=o.license_id JOIN licensing_private.operational_enrollments e ON e.organization_id=o.id CROSS JOIN licensing_private.backend_configuration c WHERE o.id='__ORG__';
DO $$ BEGIN IF (SELECT count(*) FROM activation_fixture)<>1 OR EXISTS(SELECT 1 FROM activation_fixture WHERE area IS NULL OR season IS NULL OR before_enforce OR before_license->>'status'<>'pending' OR before_backend->>'operational_enabled'<>'false' OR before_backend->>'production_approved'<>'false') OR EXISTS(SELECT 1 FROM licensing_private.devices WHERE license_id=(SELECT license FROM activation_fixture) AND revoked_at IS NULL) THEN RAISE EXCEPTION 'INACTIVE_CONFIRMED_FARM_REQUIRED';END IF;END $$;
CREATE TEMP TABLE activation_actors(user_id uuid,role text,sid uuid DEFAULT gen_random_uuid(),installation uuid DEFAULT gen_random_uuid(),secret text DEFAULT repeat('a',64),device_id uuid);
INSERT INTO activation_actors(user_id,role) SELECT owner_id,'owner' FROM activation_fixture UNION ALL SELECT manager_id,'manager' FROM activation_fixture UNION ALL SELECT m.user_id,m.role FROM licensing_private.memberships m JOIN activation_fixture f ON f.organization=m.organization_id WHERE m.revoked_at IS NULL;
INSERT INTO activation_actors(user_id,role) SELECT p.id,'outsider' FROM public.user_profiles p JOIN auth.users u ON u.id=p.id WHERE p.institution_id<>(SELECT institution FROM activation_fixture) AND u.email_confirmed_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM activation_actors a WHERE a.user_id=p.id) AND NOT EXISTS(SELECT 1 FROM licensing_private.platform_admins a WHERE a.user_id=p.id) ORDER BY p.id LIMIT 1;
DO $$ BEGIN IF (SELECT count(*) FROM activation_actors WHERE role='administrator')<>3 OR NOT EXISTS(SELECT 1 FROM activation_actors WHERE role='outsider') THEN RAISE EXCEPTION 'TEAM_AND_OTHER_FARM_REQUIRED';END IF;END $$;
INSERT INTO auth.sessions(id,user_id) SELECT sid,user_id FROM activation_actors;
GRANT ALL ON activation_fixture,activation_actors TO authenticated;
CREATE FUNCTION pg_temp.activation_actor(p_user uuid,p_session uuid,p_aal text DEFAULT 'aal1') RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 PERFORM set_config('request.jwt.claim.sub',p_user::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',p_user,'session_id',p_session,'role','authenticated','aal',p_aal)::text,true);PERFORM set_config('request.headers',jsonb_build_object('x-agrigest-institution-id',(SELECT institution FROM activation_fixture))::text,true);
END $$;
-- Uma aprovação fictícia é habilitada só nesta cópia; cobrança e offline ficam desligados.
UPDATE licensing_private.backend_configuration SET operational_enabled=true,production_approved=true,billing_enabled=false,offline_enabled=false;
UPDATE licensing_private.operational_enrollments SET enforce=true WHERE organization_id='__ORG__';
SET LOCAL ROLE authenticated;
SELECT pg_temp.activation_actor(user_id,sid,'aal2') FROM activation_actors WHERE role='manager';
SELECT licensing.admin_set_license(license,'grant_free',now()+interval '7 days','Cortesia fictícia no ensaio isolado',gen_random_uuid()) FROM activation_fixture;
SELECT pg_temp.activation_actor(user_id,sid) FROM activation_actors WHERE role='owner';
DO $$ DECLARE f record;BEGIN SELECT * INTO f FROM activation_fixture;
 IF NOT licensing.operational_can(f.institution,'areas',false) OR licensing.operational_can(f.institution,'monitoring',true) THEN RAISE EXCEPTION 'DEVICE_NOT_REQUIRED_FOR_WRITES';END IF;
 BEGIN INSERT INTO public.field_monitoring_reports(institution_id,season_id,area_id,observed_on,phenological_stage,report) VALUES(f.institution,f.season,f.area,current_date,'V1','Não deve salvar sem aparelho');RAISE EXCEPTION 'RLS_ALLOWED_UNAUTHORIZED_DEVICE';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
DO $$ DECLARE f record;a record;own record;request jsonb;id uuid;BEGIN SELECT * INTO f FROM activation_fixture;SELECT * INTO own FROM activation_actors WHERE role='owner';
 FOR a IN SELECT * FROM activation_actors WHERE role IN ('owner','administrator') ORDER BY(role='owner') DESC,user_id LOOP
  PERFORM pg_temp.activation_actor(a.user_id,a.sid);
  IF a.role='owner' THEN id:=licensing.register_device(f.license,a.installation,a.secret,'Proprietário fictício');
  ELSE
   BEGIN PERFORM licensing.register_device(f.license,a.installation,a.secret,'Administrador não pode autorizar');RAISE EXCEPTION 'ADMIN_AUTHORIZED_DEVICE';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
   request:=licensing.request_device(f.license,a.installation,a.secret,'Aparelho fictício de funcionário');
   IF licensing.operational_can(f.institution,'monitoring',true) THEN RAISE EXCEPTION 'PENDING_DEVICE_ALLOWED';END IF;
   BEGIN PERFORM licensing.review_device_request((request->>'request_id')::uuid,(request->>'version')::uuid,true);RAISE EXCEPTION 'EMPLOYEE_APPROVED_OWN_DEVICE';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
   PERFORM pg_temp.activation_actor(own.user_id,own.sid);id:=licensing.review_device_request((request->>'request_id')::uuid,(request->>'version')::uuid,true);
   IF licensing.review_device_request((request->>'request_id')::uuid,(request->>'version')::uuid,true)<>id THEN RAISE EXCEPTION 'APPROVAL_NOT_IDEMPOTENT';END IF;
   PERFORM pg_temp.activation_actor(a.user_id,a.sid);
  END IF;
  UPDATE activation_actors SET device_id=id WHERE user_id=a.user_id;
  IF NOT licensing.device_access(f.license,a.installation,a.secret) OR NOT licensing.operational_can(f.institution,'inventory',true) THEN RAISE EXCEPTION 'APPROVED_ADMIN_DENIED';END IF;
  IF licensing.device_access(f.license,a.installation,repeat('b',64)) THEN RAISE EXCEPTION 'WRONG_DEVICE_SECRET_ALLOWED';END IF;
  IF EXISTS(SELECT 1 FROM public.areas WHERE institution_id<>f.institution) OR EXISTS(SELECT 1 FROM public.products WHERE institution_id<>f.institution) THEN RAISE EXCEPTION 'FOREIGN_FARM_DATA_VISIBLE';END IF;
 END LOOP;
 PERFORM pg_temp.activation_actor(own.user_id,own.sid);
 IF (licensing.owner_devices(f.license)->>'used')::integer<>4 THEN RAISE EXCEPTION 'TEAM_DEVICE_COUNT_WRONG';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(licensing.owner_devices(f.license)->'devices')d WHERE d->>'user_email' IS NULL) THEN RAISE EXCEPTION 'DEVICE_USER_NOT_IDENTIFIED';END IF;
END $$;
-- Limite: quatro instalações da equipe + duas do proprietário; a sétima é recusada.
RESET ROLE;
CREATE TEMP TABLE extra_devices(sid uuid DEFAULT gen_random_uuid(),installation uuid DEFAULT gen_random_uuid(),device_id uuid);INSERT INTO extra_devices DEFAULT VALUES;INSERT INTO extra_devices DEFAULT VALUES;INSERT INTO extra_devices DEFAULT VALUES;
INSERT INTO auth.sessions(id,user_id) SELECT sid,(SELECT owner_id FROM activation_fixture) FROM extra_devices;
GRANT ALL ON extra_devices TO authenticated;
SET LOCAL ROLE authenticated;
DO $$ DECLARE f record;a record;n integer:=0;BEGIN SELECT * INTO f FROM activation_fixture;
 FOR a IN SELECT * FROM extra_devices ORDER BY sid LOOP n:=n+1;PERFORM pg_temp.activation_actor(f.owner_id,a.sid);
  IF n<=2 THEN UPDATE extra_devices SET device_id=licensing.register_device(f.license,a.installation,repeat('c',64),'Instalação extra fictícia') WHERE sid=a.sid;
  ELSE BEGIN PERFORM licensing.register_device(f.license,a.installation,repeat('c',64),'Sétima instalação recusada');RAISE EXCEPTION 'SEVENTH_DEVICE_ALLOWED';EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'DEVICE_LIMIT_REACHED' THEN RAISE;END IF;END;END IF;
 END LOOP;
 IF (licensing.owner_devices(f.license)->>'used')::integer<>6 THEN RAISE EXCEPTION 'SIX_DEVICE_LIMIT_WRONG';END IF;
END $$;
SELECT pg_temp.activation_actor(user_id,sid) FROM activation_actors WHERE role='outsider';
DO $$ DECLARE f record;BEGIN SELECT * INTO f FROM activation_fixture;
 IF licensing.workspace_can(f.organization,'areas',false) THEN RAISE EXCEPTION 'OUTSIDER_READ_FARM';END IF;
 BEGIN IF EXISTS(SELECT 1 FROM public.areas WHERE institution_id=f.institution) THEN RAISE EXCEPTION 'OUTSIDER_READ_FARM_ROWS';END IF;EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM licensing.owner_devices(f.license);RAISE EXCEPTION 'OUTSIDER_READ_DEVICE_LIST';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
-- Revogação retira escrita; a consulta do membro continua disponível.
SELECT pg_temp.activation_actor(user_id,sid) FROM activation_actors WHERE role='owner';
SELECT licensing.revoke_device(f.license,a.device_id) FROM activation_fixture f CROSS JOIN LATERAL(SELECT device_id FROM activation_actors WHERE role='administrator' ORDER BY user_id LIMIT 1)a;
SELECT pg_temp.activation_actor(user_id,sid) FROM activation_actors WHERE role='administrator' ORDER BY user_id LIMIT 1;
DO $$ DECLARE f record;BEGIN SELECT * INTO f FROM activation_fixture;IF licensing.operational_can(f.institution,'monitoring',true) OR NOT licensing.operational_can(f.institution,'areas',false) THEN RAISE EXCEPTION 'REVOKED_DEVICE_PERMISSION_WRONG';END IF;END $$;
-- Registro posterior à ativação: o retorno não pode apagar este lançamento.
SELECT pg_temp.activation_actor(user_id,sid) FROM activation_actors WHERE role='owner';
RESET ROLE;
UPDATE auth.sessions SET not_after=now()-interval '1 minute' WHERE id=(SELECT sid FROM activation_actors WHERE role='owner');
SET LOCAL ROLE authenticated;
DO $$ BEGIN IF licensing.workspace_can((SELECT organization FROM activation_fixture),'monitoring',true) THEN RAISE EXCEPTION 'EXPIRED_SESSION_ALLOWED';END IF;END $$;
RESET ROLE;
UPDATE auth.sessions SET not_after=NULL WHERE id=(SELECT sid FROM activation_actors WHERE role='owner');
SET LOCAL ROLE authenticated;
INSERT INTO public.field_monitoring_reports(id,institution_id,season_id,area_id,observed_on,phenological_stage,report) SELECT new_report,institution,season,area,current_date,'V2','ENSAIO ISOLADO — preservar após retorno' FROM activation_fixture;
UPDATE activation_fixture f SET saved_report=to_jsonb(r) FROM public.field_monitoring_reports r WHERE r.id=f.new_report;
-- Expiração da licença também corta escrita sem ocultar os dados históricos.
RESET ROLE;
UPDATE licensing.licenses SET valid_until=now()-interval '1 minute' WHERE id=(SELECT license FROM activation_fixture);
SET LOCAL ROLE authenticated;
DO $$ DECLARE f record;BEGIN SELECT * INTO f FROM activation_fixture;IF licensing.operational_can(f.institution,'monitoring',true) OR NOT EXISTS(SELECT 1 FROM public.field_monitoring_reports WHERE id=f.new_report) THEN RAISE EXCEPTION 'EXPIRED_LICENSE_PERMISSION_WRONG';END IF;END $$;
-- Retorno dirigido: configuração anterior e acesso legado; não restaura dump inteiro.
RESET ROLE;
UPDATE licensing_private.devices SET revoked_at=now() WHERE license_id=(SELECT license FROM activation_fixture) AND revoked_at IS NULL;
UPDATE licensing.licenses l SET status=f.before_license->>'status',complimentary=(f.before_license->>'complimentary')::boolean,valid_until=(f.before_license->>'valid_until')::timestamptz FROM activation_fixture f WHERE l.id=f.license;
UPDATE licensing_private.operational_enrollments e SET enforce=f.before_enforce FROM activation_fixture f WHERE e.organization_id=f.organization;
UPDATE licensing_private.backend_configuration c SET operational_enabled=(f.before_backend->>'operational_enabled')::boolean,production_approved=(f.before_backend->>'production_approved')::boolean,billing_enabled=(f.before_backend->>'billing_enabled')::boolean,offline_enabled=(f.before_backend->>'offline_enabled')::boolean FROM activation_fixture f;
SET LOCAL ROLE authenticated;
SELECT pg_temp.activation_actor(user_id,sid) FROM activation_actors WHERE role='owner';
DO $$ DECLARE f record;BEGIN SELECT * INTO f FROM activation_fixture;
 IF (SELECT to_jsonb(r) FROM public.field_monitoring_reports r WHERE id=f.new_report) IS DISTINCT FROM f.saved_report THEN RAISE EXCEPTION 'RETURN_LOST_LATER_RECORD';END IF;
 IF NOT licensing.operational_can(f.institution,'monitoring',true) THEN RAISE EXCEPTION 'LEGACY_OWNER_NOT_RESTORED';END IF;
END $$;
RESET ROLE;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM licensing_private.backend_configuration WHERE operational_enabled OR billing_enabled OR offline_enabled OR production_approved) OR EXISTS(SELECT 1 FROM licensing_private.operational_enrollments WHERE enforce) THEN RAISE EXCEPTION 'RETURN_LEFT_CONTROLS_ACTIVE';END IF;
 IF NOT EXISTS(SELECT 1 FROM licensing.events WHERE license_id=(SELECT license FROM activation_fixture) AND action='device_request_approved') THEN RAISE EXCEPTION 'APPROVAL_AUDIT_MISSING';END IF;
END $$;
ROLLBACK;
