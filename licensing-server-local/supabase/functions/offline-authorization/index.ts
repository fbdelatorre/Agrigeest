import {holdHostedLicensing,inactiveHostedHandler,licensingServerValue} from '../_shared/hostedGate.mjs';
import {createHostedOfflineHandler} from '../_shared/offlineRuntime.mjs';

async function start(){
 const serverValue=(name:string)=>licensingServerValue(key=>Deno.env.get(key),name);
 if(holdHostedLicensing(name=>Deno.env.get(name),'offline')){Deno.serve(inactiveHostedHandler);return;}
Deno.serve(await createHostedOfflineHandler(name=>Deno.env.get(name)));

}
await start();
