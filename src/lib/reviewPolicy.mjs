export const reviewMessage='Esta homologação permite apenas consulta. Use o aplicativo habitual para registrar dados.';
const reads=new Set(['get_area_map_summary','get_field_rainfall_totals','get_write_audit_report','list_institution_users','list_active_invitations','operational_context','operational_can','workspace_home','workspace_farms','operational_farms','operational_plans','operational_device_licenses','workspace_team','owner_devices','my_devices','operational_company_choices','invitation_preview']);
export function reviewRequestAllowed(input,init,origin){
 const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,origin),method=String(init?.method??(typeof input==='object'&&'method'in input?input.method:'GET')).toUpperCase();
 if(url.origin!==origin)return true;
 if(url.pathname.startsWith('/rest/v1/rpc/'))return ['GET','POST'].includes(method)&&reads.has(url.pathname.slice('/rest/v1/rpc/'.length));
 if(url.pathname.startsWith('/rest/v1/')||url.pathname.startsWith('/storage/v1/'))return ['GET','HEAD'].includes(method);
 if(url.pathname==='/auth/v1/token')return method==='POST'&&['password','refresh_token'].includes(url.searchParams.get('grant_type'));
 if(url.pathname==='/auth/v1/logout')return method==='POST';
 if(url.pathname==='/auth/v1/user')return method==='GET';
 return false;
}
