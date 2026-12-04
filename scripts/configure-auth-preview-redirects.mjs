// Changes only the explicitly declared additional redirect URL list.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
assert.ok(['--add-exact-preview-urls','--add-team-portal-urls','--add-licensed-web-urls','--add-main-urls'].includes(process.argv[2]));const main=process.argv[2]==='--add-main-urls',team=process.argv[2]==='--add-team-portal-urls',web=process.argv[2]==='--add-licensed-web-urls';
const pointer=main?'checks.local/licensing-local/main-rollout.local.json':web?'checks.local/licensing-local/latest-licensed-web.local.json':team?'checks.local/licensing-local/latest-team-portal.local.json':'checks.local/licensing-local/latest-auth-web.local.json',state=JSON.parse(await readFile(pointer,'utf8'));
assert.ok(main?state.prepared:state.published&&state.productionUnchanged);assert.match(state.project,/^[a-z]{20}$/);
const url=new URL(main?state.origin:state.url);assert.equal(url.protocol,'https:');if(main)assert.equal(url.origin,'https://agrigeest.netlify.app');else assert.match(url.hostname,/^[a-f0-9]{24}--agrigeest\.netlify\.app$/);
const required=[url.origin+'/login',url.origin+'/recuperar-senha',...((main||web||team||state.invitationTestOrganizationId)?[url.origin+'/convite']:[])];if(!main)assert.deepEqual(state.redirectsRequired,required);
const cli=resolve('node_modules/@supabase/cli-windows-x64/bin/supabase.exe'),readWork=join(state.folder,'remote-config-read'),work=join(state.folder,'auth-redirects');
await mkdir(join(readWork,'supabase'),{recursive:true});await mkdir(join(work,'supabase'),{recursive:true});
async function command(name,workdir,args,label){
 const r=spawnSync(cli,['config',name,'--remote='+state.project,'--workdir',workdir,...args,'--output-format','json','--log-level','error'],{encoding:'utf8',windowsHide:true,timeout:60000});
 await writeFile(join(state.folder,label+'.private.json'),r.stdout??'');await writeFile(join(state.folder,label+'.errors.private.log'),r.stderr??'');assert.equal(r.status,0,'Etapa de configuração incompleta: '+label);return JSON.parse(r.stdout);
}
await writeFile(join(readWork,'supabase','config.toml'),'project_id = "auth-config-read"\n');
await command('pull',readWork,['--yes','--force'],'config-pull');
const raw=await readFile(join(readWork,'supabase','config.toml'),'utf8'),match=raw.match(/^additional_redirect_urls\s*=\s*(\[[^\n]*\])/m);assert.ok(match,'Revisar a lista existente antes de publicar.');
const previous=JSON.parse(match[1]);assert.ok(Array.isArray(previous));const next=[...new Set([...previous,...required])];
await writeFile(join(state.folder,'auth-redirects-before.private.json'),JSON.stringify({previous,next}));
await writeFile(join(work,'supabase','config.toml'),'project_id = "auth-preview-redirects"\n[auth]\nadditional_redirect_urls = '+JSON.stringify(next)+'\n');
const before=await command('diff',work,[],'auth-redirects-diff'),changes=before.changes.filter(c=>c.declared&&['update','local_only'].includes(c.class));
assert.ok(changes.length<=1);if(changes.length){assert.deepEqual(changes[0].path,['auth','additional_redirect_urls']);assert.deepEqual(changes[0].local,next);await command('push',work,['--yes'],'auth-redirects-push');}
const after=await command('diff',work,[],'auth-redirects-after');assert.equal(after.changes.filter(c=>c.declared&&['update','local_only'].includes(c.class)).length,0);
for(const original of before.changes.filter(c=>!c.declared)){const current=after.changes.find(c=>JSON.stringify(c.path)===JSON.stringify(original.path));assert.ok(current);assert.deepEqual(current.remote,original.remote,'Outro parâmetro remoto mudou.');}
state.authRedirectsConfigured=true;state.otherManagedConfigPreserved=true;
await writeFile(pointer,JSON.stringify(state,null,2));await writeFile(join(state.folder,'auth-redirects-result.json'),JSON.stringify({passed:true,onlyRedirectsChanged:true,previousRedirectsPreserved:true,otherManagedConfigPreserved:true}));
console.log('PASS: retornos exatos autorizados, preservando os links anteriores e os demais parâmetros de Auth.');
