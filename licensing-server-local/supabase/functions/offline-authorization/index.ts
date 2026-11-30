import {createHostedOfflineHandler} from '../_shared/offlineRuntime.mjs';
Deno.serve(await createHostedOfflineHandler(name=>Deno.env.get(name)));
