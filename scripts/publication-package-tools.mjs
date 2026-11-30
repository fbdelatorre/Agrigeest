import {buildOptimizedMap} from './licensing-migration-builder.mjs';
export function installationBody(sql,{localGuard=false}={}){
 if(!/^BEGIN;/m.test(sql)||!/COMMIT;\s*$/.test(sql))throw Error('TRANSACTION_BOUNDARIES_REQUIRED');
 let body=sql.replace(/^BEGIN;\s*/m,'').replace(/COMMIT;\s*$/,'');
 if(localGuard){const guard=/^DO \$\$ BEGIN IF current_database\(\)!~'\^agrigest_licensing_pilot_\[a-f0-9\]\{12\}\$' THEN RAISE EXCEPTION '(?:LOCAL_PILOT(?:_DATABASE)?_REQUIRED|LOCAL_ONLY)';END IF;END \$\$;\s*$/m;if(!guard.test(body))throw Error('EXPECTED_INSTALLATION_GUARD_REQUIRED');body=body.replace(guard,'');}
 return body;
}
export function operationalWithoutTestSeed(sql){const start=sql.indexOf('DO $seed$'),end=sql.indexOf('END $seed$;',start);if(start<0||end<0||sql.indexOf('DO $seed$',start+1)>=0)throw Error('EXPECTED_TEST_SEED_REQUIRED');return sql.slice(0,start)+sql.slice(end+'END $seed$;'.length);}
export function buildStagedMap(original){
 const optimized=installationBody(buildOptimizedMap(original),{localGuard:true}).replace('FUNCTION public.get_area_map_summary(', 'FUNCTION licensing.scoped_area_map_summary(').replaceAll('FUNCTION public.get_area_map_summary(uuid)','FUNCTION licensing.scoped_area_map_summary(uuid)');
 const match=original.match(/AS \$function\$([\s\S]*)\$function\$/);if(!match||!/LANGUAGE sql/.test(original))throw Error('LEGACY_MAP_SQL_REQUIRED');
 const query=match[1].trim().replace(/;\s*$/,'').replaceAll('FROM operations o','FROM public.operations o').replaceAll('JOIN products p','JOIN public.products p').replaceAll('FROM areas a','FROM public.areas a').replaceAll('ST_AsGeoJSON(','public.ST_AsGeoJSON(').replaceAll('ST_GeometryN(','public.ST_GeometryN(');
 const header=original.slice(0,original.indexOf('LANGUAGE sql'));
 return `BEGIN;\n${optimized}\n${header} LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,extensions,pg_temp AS $router$\nBEGIN
 IF licensing.operational_enrolled_row('institutions',jsonb_build_object('id',licensing.current_institution())) THEN
  RETURN QUERY SELECT * FROM licensing.scoped_area_map_summary(season_id_param);
 ELSE
  RETURN QUERY ${query};
 END IF;
END $router$;
REVOKE ALL ON FUNCTION public.get_area_map_summary(uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_area_map_summary(uuid) TO authenticated;
COMMIT;`;
}
