// Client capability guard; server MFA and RLS remain authoritative.
export function managerOperationAllowed(name,args={}){
 if(['admin_release_status','admin_set_release_mode'].includes(name))return true;
 if(['manager_access','is_platform_admin','admin_accounts','admin_checkout_requests','admin_billing_queue','admin_subscription_changes','admin_pending_reactivations','admin_approve_reactivation'].includes(name))return true;
 if(['admin_set_plan_price','admin_set_extra_price'].includes(name))return true;
 if(name==='admin_create_license')return args.p_amount===0&&args.p_extras===0;
 return name==='admin_set_license'&&['grant_free','revoke_free'].includes(args.p_action);
}
