BEGIN;
DO $$ DECLARE body text;BEGIN
 body:=pg_get_functiondef('licensing_private.queue_subscription_resume(uuid,jsonb)'::regprocedure);
 IF strpos(body,'effective_on,target_minor,target_extras')=0 THEN
  IF strpos(body,'actor_id,effective_on)')=0 OR strpos(body,'::date FROM licensing.licenses WHERE id=p_license;')=0 THEN RAISE EXCEPTION 'RESUME_QUEUE_SOURCE_CHANGED';END IF;
  body:=replace(body,'actor_id,effective_on)','actor_id,effective_on,target_minor,target_extras)');body:=replace(body,'::date FROM licensing.licenses WHERE id=p_license;','::date,amount_minor,extras FROM licensing.licenses WHERE id=p_license;');EXECUTE body;
 END IF;
 body:=pg_get_functiondef('licensing.prepare_subscription_resume(uuid,uuid)'::regprocedure);
 IF strpos(body,'''amount_minor'',l.amount_minor')=0 THEN
  IF strpos(body,'''next_due_on'',job.effective_on::text)')=0 THEN RAISE EXCEPTION 'RESUME_APPROVAL_SOURCE_CHANGED';END IF;
  EXECUTE replace(body,'''next_due_on'',job.effective_on::text)','''next_due_on'',job.effective_on::text,''amount_minor'',l.amount_minor)');
 END IF;
END $$;
DO $$ DECLARE body text;old text;BEGIN
 body:=pg_get_functiondef('licensing.quote_extras(uuid,integer)'::regprocedure);
 IF strpos(body,'OR l.cancel_at_period_end OR')>0 THEN RETURN;END IF;
 old:='OR l.status<>''active''';IF strpos(body,old)=0 THEN RAISE EXCEPTION 'EXTRA_QUOTE_SOURCE_CHANGED';END IF;
 EXECUTE replace(body,old,'OR l.cancel_at_period_end OR l.status<>''active''');
END $$;
DO $$ DECLARE body text;old text;BEGIN
 body:=pg_get_functiondef('licensing.claim_subscription_change(text)'::regprocedure);
 IF strpos(body,'''renewal_cutoff''')>0 THEN RETURN;END IF;
 old:='''period'',b.period);';IF strpos(body,old)=0 THEN RAISE EXCEPTION 'SUBSCRIPTION_CLAIM_SOURCE_CHANGED';END IF;
 body:=replace(body,old,'''period'',b.period,''renewal_cutoff'',COALESCE((SELECT (valid_until AT TIME ZONE ''America/Sao_Paulo'')::date FROM licensing.licenses WHERE id=job.license_id AND cancel_at_period_end),(clock_timestamp() AT TIME ZONE ''America/Sao_Paulo'')::date)::text);');EXECUTE body;
END $$;
COMMIT;
