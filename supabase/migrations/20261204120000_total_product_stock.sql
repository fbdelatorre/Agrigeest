BEGIN;

-- Existing product totals are already inclusive of lots. Preserve all balances,
-- operations, movements and legacy lot quantities; lots now describe expiry only.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS archive_when_empty boolean NOT NULL DEFAULT false;
CREATE TABLE public.inventory_preferences(
 institution_id uuid PRIMARY KEY,
 control_stock boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.inventory_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY inventory_preferences_read ON public.inventory_preferences FOR SELECT TO authenticated
 USING(institution_id=licensing.current_institution() AND licensing.operational_can(institution_id,'inventory',false));
GRANT SELECT ON public.inventory_preferences TO authenticated;
REVOKE ALL ON public.inventory_preferences FROM anon;

-- Retain all existing validation and licensing additions; relax only the stock
-- sign rule, and only for this farm's preference (or an improving old deficit).
DO $migration$
DECLARE definition text;
BEGIN
 definition:=pg_get_functiondef('public.validate_business_values()'::regprocedure);
 IF position('OR number<0 OR' IN definition)=0 THEN RAISE EXCEPTION 'VALIDATION_DEFINITION_REVIEW_REQUIRED'; END IF;
 EXECUTE replace(definition,'OR number<0 OR',
  'OR (number<0 AND NOT (TG_TABLE_NAME=''products'' AND key=''quantity_in_stock'' AND (NOT COALESCE((SELECT control_stock FROM public.inventory_preferences WHERE institution_id=(current_row->>''institution_id'')::uuid),true) OR (TG_OP=''UPDATE'' AND number>=(previous->>key)::numeric)))) OR');
END $migration$;

CREATE FUNCTION public.inventory_name_key(p_name text) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path='' AS $$SELECT lower(regexp_replace(btrim(p_name),'\s+',' ','g'))$$;
CREATE FUNCTION public.guard_inventory_product_name() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND public.inventory_name_key(NEW.name)=public.inventory_name_key(OLD.name) THEN RETURN NEW; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.institution_id::text||':name:'||public.inventory_name_key(NEW.name),0));
 IF EXISTS(SELECT 1 FROM public.products p WHERE p.institution_id=NEW.institution_id AND p.id<>NEW.id
  AND public.inventory_name_key(p.name)=public.inventory_name_key(NEW.name)) THEN RAISE EXCEPTION 'PRODUCT_NAME_EXISTS'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_inventory_product_name BEFORE INSERT OR UPDATE OF name ON public.products
 FOR EACH ROW EXECUTE FUNCTION public.guard_inventory_product_name();
REVOKE ALL ON FUNCTION public.guard_inventory_product_name() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.normalize_operation_stock(p_items jsonb) RETURNS jsonb
 LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item jsonb; result jsonb:='[]'; quantity numeric;
BEGIN
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items)>200 THEN RAISE EXCEPTION 'INVALID_PRODUCTS_USED'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR item->>'productId' IS NULL THEN RAISE EXCEPTION 'INVALID_PRODUCTS_USED'; END IF;
  PERFORM (item->>'productId')::uuid;
  quantity:=(item->>'quantity')::numeric;
  IF quantity IS NULL OR quantity::text IN('NaN','Infinity','-Infinity') OR quantity<=0 OR quantity>1e12 THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  IF item->>'dose' IS NOT NULL AND ((item->>'dose')::numeric<0 OR (item->>'dose')::numeric::text IN('NaN','Infinity','-Infinity')) THEN RAISE EXCEPTION 'INVALID_DOSE'; END IF;
  result:=result||jsonb_build_array(item-'lotId'-'lotAllocations');
 END LOOP;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.previous_operation_stock(p_operation public.operations) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actual jsonb; expected jsonb; totals jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_object('productId',m.product_id,'quantity',-m.quantity)) INTO actual
 FROM public.inventory_movements m WHERE m.operation_id=p_operation.id AND m.institution_id=p_operation.institution_id
 AND m.movement_type='OPERATION_CONSUMPTION' AND NOT EXISTS(SELECT 1 FROM public.inventory_movements r WHERE r.reversal_of=m.id);
 IF actual IS NOT NULL THEN
  SELECT jsonb_object_agg(id,q) INTO expected FROM(SELECT x->>'productId' id,sum((x->>'quantity')::numeric) q
   FROM jsonb_array_elements(public.normalize_operation_stock(COALESCE(p_operation.products_used,'[]'))) x GROUP BY 1)s;
  SELECT jsonb_object_agg(id,q) INTO totals FROM(SELECT x->>'productId' id,sum((x->>'quantity')::numeric) q FROM jsonb_array_elements(actual)x GROUP BY 1)s;
  IF expected IS DISTINCT FROM totals THEN RAISE EXCEPTION 'LEGACY_STOCK_REVIEW_REQUIRED'; END IF;
  RETURN actual;
 END IF;
 RETURN public.normalize_operation_stock(COALESCE(p_operation.products_used,'[]'));
END $$;

CREATE OR REPLACE FUNCTION public.apply_operation_stock(p_operation public.operations,p_old jsonb,p_new jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE product public.products; product_id uuid; line record; movement record;
 old_quantity numeric; new_quantity numeric; after_total numeric; control boolean; ledger boolean;
 group_id uuid:=gen_random_uuid(); has_movements boolean:=false;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_operation.institution_id::text||':inventory',0));
 SELECT control_stock INTO control FROM public.inventory_preferences WHERE institution_id=p_operation.institution_id;
 control:=COALESCE(control,true);
 FOR product_id IN SELECT DISTINCT (x->>'productId')::uuid FROM jsonb_array_elements(p_old||p_new)x ORDER BY 1 LOOP
  SELECT * INTO product FROM public.products WHERE id=product_id AND institution_id=p_operation.institution_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'HISTORICAL_PRODUCT_UNAVAILABLE'; END IF;
  SELECT COALESCE(sum((x->>'quantity')::numeric),0) INTO old_quantity FROM jsonb_array_elements(p_old)x WHERE (x->>'productId')::uuid=product_id;
  SELECT COALESCE(sum((x->>'quantity')::numeric),0) INTO new_quantity FROM jsonb_array_elements(p_new)x WHERE (x->>'productId')::uuid=product_id;
  IF product.archived_at IS NOT NULL AND old_quantity=0 AND new_quantity>0 THEN RAISE EXCEPTION 'PRODUCT_ARCHIVED'; END IF;
  after_total:=product.quantity_in_stock+old_quantity-new_quantity;
  IF control AND new_quantity>old_quantity AND after_total<0 THEN RAISE EXCEPTION 'INSUFFICIENT_PRODUCT_STOCK'; END IF;
  UPDATE public.products SET quantity_in_stock=after_total,
   archived_at=CASE WHEN archive_when_empty AND after_total=0 THEN COALESCE(archived_at,clock_timestamp())
    WHEN archived_at IS NOT NULL AND old_quantity>new_quantity THEN NULL ELSE archived_at END,
   updated_at=CASE WHEN old_quantity<>new_quantity THEN clock_timestamp() ELSE updated_at END
   WHERE id=product_id;
 END LOOP;
 SELECT opening_balance_complete INTO ledger FROM public.institution_ledger_config WHERE institution_id=p_operation.institution_id;
 IF NOT COALESCE(ledger,false) THEN RETURN; END IF;
 FOR movement IN SELECT m.* FROM public.inventory_movements m WHERE m.operation_id=p_operation.id AND m.institution_id=p_operation.institution_id
  AND m.movement_type='OPERATION_CONSUMPTION' AND NOT EXISTS(SELECT 1 FROM public.inventory_movements r WHERE r.reversal_of=m.id) ORDER BY m.id LOOP
  has_movements:=true;
  INSERT INTO public.inventory_movements(institution_id,product_id,lot_id,lot_number_snapshot,operation_id,movement_group_id,movement_kind,movement_type,
   quantity,unit_snapshot,unit_cost,total_cost,reason,source_type,reversal_of,idempotency_key,created_by)
  VALUES(movement.institution_id,movement.product_id,movement.lot_id,movement.lot_number_snapshot,p_operation.id,group_id,'PHYSICAL','REVERSAL',
   -movement.quantity,movement.unit_snapshot,movement.unit_cost,-movement.total_cost,'Edição ou cancelamento da operação','operation',movement.id,'op-reversal:'||movement.id,auth.uid());
 END LOOP;
 IF NOT has_movements THEN
  FOR line IN SELECT x FROM jsonb_array_elements(p_old)x LOOP
   INSERT INTO public.inventory_movements(institution_id,product_id,operation_id,movement_group_id,movement_kind,movement_type,quantity,
    unit_snapshot,reason,source_type,idempotency_key,created_by)
   SELECT p_operation.institution_id,p.id,p_operation.id,group_id,'PHYSICAL','ADJUSTMENT_IN',(line.x->>'quantity')::numeric,p.unit,
    'Estorno de consumo legado sem movimento de origem','operation',gen_random_uuid()::text,auth.uid() FROM public.products p WHERE p.id=(line.x->>'productId')::uuid;
  END LOOP;
 END IF;
 FOR line IN SELECT x FROM jsonb_array_elements(p_new)x LOOP
  INSERT INTO public.inventory_movements(institution_id,product_id,operation_id,movement_group_id,movement_kind,movement_type,quantity,
   unit_snapshot,unit_cost,total_cost,source_type,idempotency_key,created_by,effective_at)
  SELECT p_operation.institution_id,p.id,p_operation.id,group_id,'PHYSICAL','OPERATION_CONSUMPTION',-(line.x->>'quantity')::numeric,p.unit,
   COALESCE((line.x->>'unitPriceSnapshot')::numeric,p.price),-(line.x->>'quantity')::numeric*COALESCE((line.x->>'unitPriceSnapshot')::numeric,p.price),
   'operation',gen_random_uuid()::text,auth.uid(),p_operation.start_date FROM public.products p WHERE p.id=(line.x->>'productId')::uuid;
 END LOOP;
END $$;

CREATE FUNCTION public.total_inventory_write(p_request_id uuid,p_action text,p_payload jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE institution uuid; receipt public.record_write_receipts; request jsonb; result jsonb;
 product public.products; lot public.product_lots; quantity numeric; delta numeric; cost numeric; control boolean; ledger boolean; item jsonb;
BEGIN
 PERFORM licensing.require_operational('inventory',false);
 institution:=licensing.current_institution();
 IF institution IS NULL OR auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='42501'; END IF;
 IF p_request_id IS NULL OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR length(p_payload::text)>65536
  OR p_action NOT IN('create','receive','adjust','archive','expiry_save','expiry_delete','preferences') THEN RAISE EXCEPTION 'INVALID_STOCK_REQUEST'; END IF;
 request:=jsonb_build_object('action',p_action,'payload',p_payload);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,0));
 SELECT * INTO receipt FROM public.record_write_receipts WHERE request_id=p_request_id;
 IF FOUND THEN
  IF receipt.institution_id IS DISTINCT FROM institution THEN RAISE EXCEPTION 'RECEIPT_FARM_SCOPE_MISMATCH' USING ERRCODE='42501'; END IF;
  IF receipt.actor_id<>auth.uid() OR receipt.request<>request THEN RAISE EXCEPTION 'REQUEST_KEY_REUSED'; END IF;
  RETURN receipt.result;
 END IF;
 PERFORM licensing.require_operational('inventory',true);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(institution::text||':inventory',0));
 SELECT COALESCE((SELECT control_stock FROM public.inventory_preferences WHERE institution_id=institution),true) INTO control;
 IF p_action='preferences' THEN
  IF jsonb_typeof(p_payload->'control_stock') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_PREFERENCES'; END IF;
  INSERT INTO public.inventory_preferences(institution_id,control_stock) VALUES(institution,(p_payload->>'control_stock')::boolean)
   ON CONFLICT(institution_id) DO UPDATE SET control_stock=excluded.control_stock,updated_at=clock_timestamp();
  result:=jsonb_build_object('control_stock',(p_payload->>'control_stock')::boolean);
 ELSIF p_action='create' THEN
  IF jsonb_typeof(COALESCE(p_payload->'expirations','[]'))<>'array' OR jsonb_array_length(COALESCE(p_payload->'expirations','[]'))>100 THEN RAISE EXCEPTION 'INVALID_EXPIRATIONS'; END IF;
  IF (p_payload->>'price')::numeric::text IN('NaN','Infinity','-Infinity') OR (p_payload->>'min_stock_level')::numeric::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_PRICE'; END IF;
  quantity:=(p_payload->>'quantity')::numeric;
  IF quantity IS NULL OR quantity<0 OR quantity>1e12 OR quantity::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
  result:=public.create_product_with_lots(p_payload->>'name',p_payload->>'category',p_payload->>'unit',
   COALESCE((p_payload->>'min_stock_level')::numeric,0),(p_payload->>'price')::numeric,p_payload->>'supplier',p_payload->>'description',quantity,'[]');
  product:=jsonb_populate_record(NULL::public.products,result->'product');
  IF NULLIF(btrim(p_payload->>'crop'),'') IS NOT NULL THEN
   -- Existing seed RPC performs all catalog validation, with zero extra stock.
   PERFORM public.update_product_with_crop(jsonb_build_object('p_product_id',product.id,'p_name',product.name,'p_category',product.category,
    'p_unit',product.unit,'p_min_stock_level',product.min_stock_level,'p_price',product.price,'p_supplier',product.supplier,'p_description',product.description,
    'p_expected_updated_at',product.updated_at),p_payload->>'crop');
  END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'expirations','[]')) LOOP
   IF NULLIF(btrim(item->>'lot_number'),'') IS NULL THEN RAISE EXCEPTION 'INVALID_LOT_NUMBER'; END IF;
   INSERT INTO public.product_lots(product_id,lot_number,quantity,expiration_date) VALUES(product.id,btrim(item->>'lot_number'),0,NULLIF(item->>'expiration_date','')::date);
  END LOOP;
  SELECT to_jsonb(p) INTO result FROM public.products p WHERE p.id=product.id;
 ELSE
  SELECT * INTO product FROM public.products WHERE id=(p_payload->>'product_id')::uuid AND institution_id=institution FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRODUCT_NOT_FOUND_OR_FORBIDDEN'; END IF;
  IF p_payload->>'expected_updated_at' IS NOT NULL AND date_trunc('milliseconds',product.updated_at)<>
   date_trunc('milliseconds',(p_payload->>'expected_updated_at')::timestamptz) THEN RAISE EXCEPTION 'RECORD_CONFLICT' USING ERRCODE='40001'; END IF;
  IF p_action IN('receive','adjust') THEN
   cost:=COALESCE((p_payload->>'unit_cost')::numeric,product.price);
   IF cost<0 OR cost>1e12 OR cost::text IN('NaN','Infinity','-Infinity') THEN RAISE EXCEPTION 'INVALID_UNIT_COST'; END IF;
   quantity:=(p_payload->>'quantity')::numeric;
   IF quantity IS NULL OR abs(quantity)>1e12 OR quantity::text IN('NaN','Infinity','-Infinity') OR (p_action='receive' AND quantity<=0)
    OR (p_action='adjust' AND control AND quantity<0) THEN RAISE EXCEPTION 'INVALID_QUANTITY'; END IF;
   IF p_action='adjust' THEN
    IF NULLIF(btrim(p_payload->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'INVALID_REASON'; END IF;
    IF p_payload->>'expected_quantity' IS NULL OR product.quantity_in_stock<>(p_payload->>'expected_quantity')::numeric THEN RAISE EXCEPTION 'RECORD_CONFLICT' USING ERRCODE='40001'; END IF;
    delta:=quantity-product.quantity_in_stock;
   ELSE delta:=quantity; END IF;
   UPDATE public.products SET quantity_in_stock=quantity_in_stock+delta,archived_at=NULL,archive_when_empty=false,updated_at=clock_timestamp() WHERE id=product.id;
   SELECT opening_balance_complete INTO ledger FROM public.institution_ledger_config WHERE institution_id=institution;
   IF COALESCE(ledger,false) AND delta<>0 THEN
    INSERT INTO public.inventory_movements(institution_id,product_id,movement_group_id,movement_kind,movement_type,quantity,unit_snapshot,
     unit_cost,total_cost,reason,source_type,idempotency_key,created_by,notes)
    VALUES(institution,product.id,gen_random_uuid(),'PHYSICAL',CASE WHEN p_action='receive' THEN 'STOCK_IN' WHEN delta>0 THEN 'ADJUSTMENT_IN' ELSE 'ADJUSTMENT_OUT' END,
     delta,product.unit,cost,delta*cost,p_payload->>'reason','manual','total-stock:'||p_request_id,auth.uid(),p_payload->>'notes');
   END IF;
  ELSIF p_action='archive' THEN
   IF p_payload->>'expected_quantity' IS NULL OR product.quantity_in_stock<>(p_payload->>'expected_quantity')::numeric THEN RAISE EXCEPTION 'RECORD_CONFLICT' USING ERRCODE='40001'; END IF;
   UPDATE public.products SET archived_at=clock_timestamp(),archive_when_empty=true,updated_at=clock_timestamp() WHERE id=product.id;
  ELSIF p_action IN('expiry_save','expiry_delete') THEN
   IF p_payload->>'lot_id' IS NOT NULL THEN
    SELECT * INTO lot FROM public.product_lots WHERE id=(p_payload->>'lot_id')::uuid AND product_id=product.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'LOT_NOT_FOUND_OR_MISMATCH'; END IF;
    IF p_payload->>'expected_lot_updated_at' IS NULL OR date_trunc('milliseconds',lot.updated_at)<>
     date_trunc('milliseconds',(p_payload->>'expected_lot_updated_at')::timestamptz) THEN RAISE EXCEPTION 'RECORD_CONFLICT' USING ERRCODE='40001'; END IF;
   ELSIF p_action='expiry_delete' THEN RAISE EXCEPTION 'INVALID_LOT'; END IF;
   IF p_action='expiry_delete' THEN
    UPDATE public.product_lots SET archived_at=clock_timestamp(),archived_by=auth.uid(),updated_at=clock_timestamp() WHERE id=lot.id;
   ELSE
    IF NULLIF(btrim(p_payload->>'lot_number'),'') IS NULL THEN RAISE EXCEPTION 'INVALID_LOT_NUMBER'; END IF;
    IF lot.id IS NULL THEN
     INSERT INTO public.product_lots(product_id,lot_number,quantity,expiration_date) VALUES(product.id,btrim(p_payload->>'lot_number'),0,NULLIF(p_payload->>'expiration_date','')::date);
    ELSE
     UPDATE public.product_lots SET lot_number=btrim(p_payload->>'lot_number'),expiration_date=NULLIF(p_payload->>'expiration_date','')::date,
      updated_at=clock_timestamp() WHERE id=lot.id;
    END IF;
   END IF;
  END IF;
  SELECT to_jsonb(p) INTO result FROM public.products p WHERE p.id=product.id;
 END IF;
 INSERT INTO public.record_write_receipts(request_id,actor_id,institution_id,request,result) VALUES(p_request_id,auth.uid(),institution,request,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.total_inventory_write(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.total_inventory_write(uuid,text,jsonb) TO authenticated;

-- Preserve the deployed licensing/receipt checks on legacy entry corrections.
DO $migration$
DECLARE definition text; first_pos integer; last_pos integer;
BEGIN
 definition:=pg_get_functiondef('public.correct_stock_entry(uuid,uuid,numeric,text)'::regprocedure);
 first_pos:=strpos(definition,'  IF original.lot_id IS NOT NULL THEN');
 last_pos:=strpos(definition,'  INSERT INTO public.inventory_movements');
 IF first_pos=0 OR last_pos<=first_pos THEN RAISE EXCEPTION 'CORRECTION_DEFINITION_REVIEW_REQUIRED'; END IF;
 definition:=substring(definition FROM 1 FOR first_pos-1)||$body$
  IF delta<0 AND product.quantity_in_stock+delta<0 AND COALESCE((SELECT control_stock FROM public.inventory_preferences WHERE institution_id=institution),true) THEN RAISE EXCEPTION 'INSUFFICIENT_PRODUCT_STOCK'; END IF;
  UPDATE public.products SET quantity_in_stock=quantity_in_stock+delta,
   archived_at=CASE WHEN archive_when_empty AND quantity_in_stock+delta=0 THEN COALESCE(archived_at,clock_timestamp()) WHEN delta>0 THEN NULL ELSE archived_at END,
   updated_at=clock_timestamp() WHERE id=product.id;
$body$||substring(definition FROM last_pos);
 -- Serialize against operation consumption and preference changes before locks.
 definition:=replace(definition,'  SELECT * INTO original FROM public.inventory_movements',
  '  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(institution::text||'':inventory'',0)); SELECT * INTO original FROM public.inventory_movements');
 EXECUTE definition;
 definition:=pg_get_functiondef('public.get_write_audit_report()'::regprocedure);
 IF strpos(definition,'WHERE total<lots OR abs(total-ledger)')=0 THEN RAISE EXCEPTION 'AUDIT_DEFINITION_REVIEW_REQUIRED'; END IF;
 EXECUTE replace(definition,'WHERE total<lots OR abs(total-ledger)','WHERE abs(total-ledger)');
END $migration$;
COMMIT;
