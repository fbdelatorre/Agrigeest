import {PGlite} from '@electric-sql/pglite';import {readFile} from 'node:fs/promises';
export async function stockDatabase(){const db=new PGlite();const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;const tenant=id(1),user=id(2),area=id(3),season=id(4),product=id(5),lot1=id(6),lot2=id(7);
    await db.exec(`
      CREATE ROLE authenticated; CREATE ROLE anon;
      CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT current_setting('test.user',true)::uuid$$;
      CREATE TABLE user_profiles(id uuid PRIMARY KEY,institution_id uuid,is_admin boolean);
      CREATE TABLE areas(id uuid PRIMARY KEY,institution_id uuid,name text,size numeric,unit text,location text,description text,updated_at timestamptz DEFAULT now());
      CREATE TABLE seasons(id uuid PRIMARY KEY,institution_id uuid,name text,start_date date,end_date date,description text,updated_at timestamptz DEFAULT now());
      CREATE TABLE products(id uuid PRIMARY KEY,institution_id uuid,name text,unit text,price numeric,quantity_in_stock numeric,updated_at timestamptz DEFAULT now());
      CREATE TABLE product_lots(id uuid PRIMARY KEY,product_id uuid REFERENCES products(id) ON DELETE RESTRICT,lot_number text,quantity numeric,archived_at timestamptz,updated_at timestamptz DEFAULT now());
      CREATE TABLE operations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid,user_id uuid,area_id uuid REFERENCES areas(id),season_id uuid REFERENCES seasons(id),
        type text,start_date timestamptz,end_date timestamptz,next_operation_date timestamptz,description text,operated_by text,notes text,products_used jsonb,
        operation_size numeric,yield_per_hectare numeric,seeds_per_hectare numeric,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),
        status text DEFAULT 'active',cancelled_at timestamptz,cancelled_by uuid);
      CREATE TABLE machinery(id uuid PRIMARY KEY,institution_id uuid,name text,description text,model text,year int);
      CREATE TABLE maintenance_types(id uuid PRIMARY KEY,institution_id uuid,name text,description text);
      CREATE TABLE maintenances(id uuid PRIMARY KEY,institution_id uuid,machinery_id uuid,maintenance_type_id uuid,description text,material_used text,date date,machine_hours numeric,cost numeric,notes text);
      CREATE TABLE notes(id uuid PRIMARY KEY,institution_id uuid,title text,content text,note_date date,is_completed boolean,completed_date date);
      CREATE TABLE precision_zones(id uuid PRIMARY KEY,institution_id uuid,name text,campaign text,geometry jsonb);
      CREATE TABLE precision_samples(id uuid PRIMARY KEY,institution_id uuid,zone_id uuid REFERENCES precision_zones(id),label text,lab_code text,status text,responsible text,laboratory text,notes text,collected_at timestamptz,sample_type text,sample_mode text,subsample_count int,depth_from_cm numeric,depth_to_cm numeric);
      CREATE TABLE precision_lab_imports(id uuid PRIMARY KEY,institution_id uuid);
      CREATE TABLE precision_lab_results(id uuid PRIMARY KEY,sample_id uuid REFERENCES precision_samples(id),parameter text,value numeric,original_value text,unit text,method text,material text);
      CREATE TABLE institution_ledger_config(institution_id uuid PRIMARY KEY,opening_balance_complete boolean);
      CREATE TABLE inventory_movements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid,product_id uuid,lot_id uuid,lot_number_snapshot text,operation_id uuid,
        movement_group_id uuid,movement_kind text,movement_type text,quantity numeric CHECK(quantity<>0),unit_snapshot text,unit_cost numeric,total_cost numeric,reason text,
        source_type text,reversal_of uuid,idempotency_key text,created_by uuid,notes text,created_at timestamptz DEFAULT now(),effective_at timestamptz DEFAULT now(),UNIQUE(institution_id,idempotency_key));
      GRANT USAGE ON SCHEMA auth TO authenticated; GRANT SELECT ON user_profiles,areas,seasons,products TO authenticated;
      INSERT INTO user_profiles VALUES('${user}','${tenant}',true),('${id(20)}','${id(21)}',false);
      INSERT INTO areas VALUES('${area}','${tenant}','A',100,'hectare','','',now());
      INSERT INTO seasons VALUES('${season}','${tenant}','S','2026-01-01','2026-12-31','',now());
      INSERT INTO products VALUES('${product}','${tenant}','Produto','L',10,100,now());
      INSERT INTO product_lots VALUES('${lot1}','${product}','L1',40,NULL,now()),('${lot2}','${product}','L2',30,NULL,now());
      INSERT INTO institution_ledger_config VALUES('${tenant}',true);
      ALTER TABLE products ALTER COLUMN id SET DEFAULT gen_random_uuid();
      ALTER TABLE products ADD COLUMN category text, ADD COLUMN min_stock_level numeric DEFAULT 0, ADD COLUMN supplier text, ADD COLUMN description text, ADD COLUMN user_id uuid, ADD COLUMN created_at timestamptz DEFAULT now();
      ALTER TABLE product_lots ALTER COLUMN id SET DEFAULT gen_random_uuid();
      ALTER TABLE product_lots ADD COLUMN expiration_date date, ADD COLUMN created_at timestamptz DEFAULT now(), ADD COLUMN archived_by uuid;
    `);
    for (const filename of ['20261008172900_adapt_rpcs_for_ledger_dualwrite.sql','20261008174015_create_stock_operations_rpcs.sql',
      '20261009113314_create_receive_and_classify_rpcs.sql','20261008122452_create_update_product_details_rpc.sql.sql',
      '20261117150000_create_field_monitoring_and_rainfall.sql','20261117160000_allow_field_outbox_ids.sql',
      '20261118210000_audited_record_mutations.sql','20261118210100_restore_atomic_stock_accounting.sql',
      '20261118210200_stock_requests_and_audit_report.sql']) {
      await db.exec(await readFile(new URL('../../supabase/migrations/' + filename, import.meta.url), 'utf8'));
    }

return {db,id,tenant,user,area,season,product,lot1,lot2};}
