-- Retomar uma aprovação existente após novo login, sem criar aparelho ou pedido.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION licensing.resume_device(p_license uuid,p_installation uuid,p_secret text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid;d licensing_private.devices;sid uuid;
BEGIN
 actor:=licensing_private.device_actor(p_license);
 IF p_installation IS NULL OR p_secret IS NULL OR p_secret!~'^[a-f0-9]{64}$' THEN RETURN false;END IF;
 PERFORM 1 FROM licensing.licenses WHERE id=p_license FOR UPDATE;
 IF NOT licensing_private.license_live(p_license) THEN RETURN false;END IF;
 SELECT * INTO d FROM licensing_private.devices WHERE license_id=p_license AND user_id=actor AND installation_id=p_installation FOR UPDATE;
 IF d.id IS NULL OR d.revoked_at IS NOT NULL OR d.secret_hash IS DISTINCT FROM sha256(convert_to(p_secret,'UTF8'))
  OR NOT licensing_private.device_was_approved(d.id) THEN RETURN false;END IF;
 sid:=(auth.jwt()->>'session_id')::uuid;
 IF EXISTS(SELECT 1 FROM licensing_private.devices WHERE license_id=p_license AND user_id=actor AND session_id=sid AND revoked_at IS NULL AND id<>d.id) THEN RETURN false;END IF;
 IF d.session_id IS DISTINCT FROM sid THEN
  UPDATE licensing_private.devices SET session_id=sid,last_seen_at=now() WHERE id=d.id;
  INSERT INTO licensing.events(license_id,actor_id,action,details) VALUES(p_license,actor,'approved_device_session_resumed',jsonb_build_object('device_id',d.id));
 END IF;
 RETURN licensing.device_access(p_license,p_installation,p_secret);
END $$;
REVOKE ALL ON FUNCTION licensing.resume_device(uuid,uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION licensing.resume_device(uuid,uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
