BEGIN;
DO $$ BEGIN IF current_database()!~'^agrigest_release_test_[a-f0-9]{12}$' THEN RAISE EXCEPTION 'ISOLATED_RELEASE_TEST_REQUIRED';END IF;END $$;
CREATE TEMP TABLE staged_actor(owner_id uuid,institution uuid,season uuid);
INSERT INTO staged_actor SELECT o.owner_id,e.institution_id,s.id FROM licensing_private.operational_enrollments e JOIN licensing_private.organizations o ON o.id=e.organization_id JOIN LATERAL(SELECT id FROM public.seasons WHERE institution_id=e.institution_id ORDER BY id LIMIT 1)s ON true;
DO $$ BEGIN IF (SELECT count(*) FROM staged_actor)<>1 THEN RAISE EXCEPTION 'SINGLE_CONFIRMED_FARM_REQUIRED';END IF;END $$;
GRANT SELECT ON staged_actor TO authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',owner_id::text,true),set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true) FROM staged_actor;
DO $$ DECLARE a record;expected integer;observed integer;BEGIN
 SELECT * INTO a FROM staged_actor;
 SELECT count(*) INTO expected FROM public.areas WHERE institution_id=a.institution;
 SELECT count(*) INTO observed FROM public.get_area_map_summary(a.season);
 IF expected=0 OR observed<>expected THEN RAISE EXCEPTION 'STAGED_MAP_BROKE_LEGACY_ACCESS';END IF;
END $$;
RESET ROLE;
-- Outra fazenda legada fictícia, sem licença. O perfil só muda nesta transação.
SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claims','{}',true);
UPDATE staged_actor SET institution=gen_random_uuid(),season=gen_random_uuid();
INSERT INTO public.institutions(id,name,created_by) SELECT institution,'Legado fictício revertido',owner_id FROM staged_actor;
INSERT INTO public.seasons(id,name,start_date,user_id,institution_id) SELECT season,'Safra fictícia',current_date,owner_id,institution FROM staged_actor;
INSERT INTO public.areas(id,name,size,unit,user_id,institution_id) SELECT gen_random_uuid(),'Talhão fictício',1,'hectare',owner_id,institution FROM staged_actor;
UPDATE public.user_profiles p SET institution_id=a.institution FROM staged_actor a WHERE p.id=a.owner_id;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',owner_id::text,true),set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',owner_id)::text,true) FROM staged_actor;
DO $$ DECLARE a record;BEGIN
 SELECT * INTO a FROM staged_actor;
 IF NOT FOUND OR (SELECT count(*) FROM public.get_area_map_summary(a.season))<>1 THEN RAISE EXCEPTION 'UNENROLLED_FARM_MAP_CHANGED';END IF;
END $$;
RESET ROLE;
ROLLBACK;
